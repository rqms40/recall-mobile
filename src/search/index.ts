import { residenceQuery, resolveHome } from '../domain/residence.ts';
import { destination, visits } from '../domain/visits.ts';
import type { Memory } from '../domain/memory.ts';
import type { Database } from '../storage/database.ts';
import { dimensions, dot, modelVersion, WordVectors } from './vectors.ts';
import { canonical, describesColor, isShade, matchingTerms, matchQuery, tokens } from './tokens.ts';

export const searchSchema = `
CREATE VIRTUAL TABLE memory_fts USING fts5(id UNINDEXED,text,tokenize='unicode61 remove_diacritics 2');
INSERT INTO memory_fts(memory_fts, rank) VALUES('secure-delete',1);
INSERT INTO memory_fts(id,text) SELECT id,text FROM memories;
CREATE TABLE embeddings(
 memory_id TEXT NOT NULL PRIMARY KEY REFERENCES memories(id) ON DELETE CASCADE,
 revision INTEGER NOT NULL, model TEXT NOT NULL, vector BLOB NOT NULL
);
CREATE TRIGGER index_memory AFTER INSERT ON memories BEGIN
 INSERT INTO memory_fts(id,text) VALUES(new.id,new.text);
END;
CREATE TRIGGER reindex_memory AFTER UPDATE OF text ON memories WHEN new.text<>old.text BEGIN
 DELETE FROM memory_fts WHERE id=old.id;
 INSERT INTO memory_fts(id,text) VALUES(new.id,new.text);
 DELETE FROM embeddings WHERE memory_id=old.id;
END;
CREATE TRIGGER unindex_memory AFTER DELETE ON memories BEGIN
 DELETE FROM memory_fts WHERE id=old.id;
END;
`;

type Indexed = { revision: number; vector: Float32Array };
type Row = { memory_id: string; revision: number; vector: Uint8Array };
export type Hit = { id: string; score: number; method: 'keyword' | 'semantic' };

export function storeVector(db: Database, memory: Memory, vector: Float32Array) {
  if (vector.length !== dimensions) throw Error('Invalid embedding size');
  db.runSync(
    `INSERT OR REPLACE INTO embeddings(memory_id,revision,model,vector)
    SELECT id,revision,?,? FROM memories WHERE id=? AND revision=? AND text=?`,
    modelVersion,
    new Uint8Array(vector.buffer, vector.byteOffset, vector.byteLength),
    memory.id,
    memory.revision ?? 1,
    memory.text,
  );
}

function confidence(words: string[], text: string, model?: WordVectors, target?: string) {
  const trip = words.some((word) => canonical(word) === 'go');
  if (trip) {
    // Never substitute a similar vector for a destination. Match the place
    // (and explicit travel companions) within a completed first-person visit.
    const detail = words.filter((w) => canonical(w) !== 'go');
    const supported = visits(text).some(({ place, evidence }) => {
      const location = tokens(place);
      if (target) {
        const requested = tokens(target);
        if (
          requested.length
            ? !requested.every((word) => location.includes(word))
            : place.toLowerCase() !== target.toLowerCase()
        )
          return false;
      }
      const terms = tokens(evidence);
      return detail.every((word) => location.includes(word) || terms.includes(word));
    });
    if (!supported) return;
  }
  const source = tokens(text);
  const set = new Set(source.map(canonical));
  if (trip) set.add('go');
  let literal = 0,
    related = 0,
    unknown = 0,
    learned = false;
  for (const word of words) {
    if (source.includes(word)) {
      literal++;
      continue;
    }
    if (/\p{N}/u.test(word)) return;
    if (set.has(canonical(word))) {
      related++;
      continue;
    }
    // A color attribute may be implicit. A specific color cannot be
    // replaced by a nearby yet different color in vector space.
    if (canonical(word) === 'color') {
      if (!describesColor(words.map(canonical), text)) return;
      related++;
      continue;
    }
    if (word.length <= 2 || isShade(canonical(word))) return;
    const query = model?.word(word);
    let similarity = 0;
    if (query)
      for (const token of source.slice(0, 100)) {
        const vector = model?.word(token);
        if (vector) similarity = Math.max(similarity, dot(query, vector));
      }
    if (similarity >= 0.7) {
      related += similarity;
      learned = true;
    } else unknown++;
  }
  // A weak overlap (a color, a preposition or an unrelated name) is not evidence.
  if (unknown > 0 || literal + related === 0) return;
  return { literal, related, learned };
}

export class Retrieval {
  private db: Database;
  private model?: WordVectors;
  private vectors = new Map<string, Indexed>();
  constructor(db: Database) {
    this.db = db;
  }
  get ready() {
    return this.model !== undefined;
  }
  use(model: WordVectors) {
    this.model = model;
    this.db.runSync('DELETE FROM embeddings WHERE model<>?', modelVersion);
    for (const row of this.db.getAllSync<Row>(
      'SELECT memory_id,revision,vector FROM embeddings WHERE model=?',
      modelVersion,
    )) {
      if (row.vector.byteLength !== dimensions * 4) continue;
      this.vectors.set(row.memory_id, {
        revision: row.revision,
        vector: new Float32Array(row.vector.slice().buffer),
      });
    }
  }
  // Called synchronously on a save or deletion, before a later query can use stale data.
  invalidate(memories: Memory[]) {
    const revisions = new Map(memories.map((m) => [m.id, m.revision ?? 1]));
    for (const [id, v] of this.vectors)
      if (revisions.get(id) !== v.revision) this.vectors.delete(id);
  }
  *index(memories: Memory[]) {
    if (!this.model) return;
    for (const m of memories) {
      const revision = m.revision ?? 1;
      if (this.vectors.get(m.id)?.revision === revision) continue;
      const vector = this.model.embed(tokens(m.text));
      storeVector(this.db, m, vector);
      if (
        this.db.getFirstSync(
          'SELECT 1 FROM embeddings WHERE memory_id=? AND revision=? AND model=?',
          m.id,
          revision,
          modelVersion,
        )
      )
        this.vectors.set(m.id, { revision, vector });
      yield m.id;
    }
  }
  find(
    question: string,
    memories: Memory[],
    limit = 4,
    newest = false,
    options?: { accept?: (memory: Memory) => boolean; order?: (memory: Memory) => number },
  ): Hit[] {
    const home = residenceQuery(question);
    if (home && limit > 0) {
      const pool = options?.accept ? memories.filter(options.accept) : memories;
      const personal = pool.filter((m) => !m.sample);
      return resolveHome(home, personal.length ? personal : pool)
        .notes.slice(0, limit)
        .map((m) => ({ id: m.id, method: 'keyword' as const, score: 1 }));
    }
    const words = tokens(question);
    if (!words.length || words.length > 24 || limit <= 0) return [];
    if (!memories.length) return [];
    // FTS rank across the entire database is not the rank within a library
    // filter. Intersect with the eligible IDs before any ranking or limit.
    const allowed = new Set(memories.map((m) => m.id));
    const lexical = new Set(
      this.db
        .getAllSync<{ id: string }>(
          'SELECT id FROM memory_fts WHERE memory_fts MATCH ?',
          matchQuery(words),
        )
        .filter((r) => allowed.has(r.id))
        .map((r) => r.id),
    );
    const query = this.model?.embed(words);
    const ranking = memories.map((m) => {
      const entry = this.vectors.get(m.id);
      return {
        m,
        similarity: query && entry?.revision === (m.revision ?? 1) ? dot(query, entry.vector) : 0,
      };
    });
    const candidates = new Set([
      ...lexical,
      ...ranking
        .filter((r) => r.similarity > 0.13)
        .sort((a, b) => b.similarity - a.similarity)
        .slice(0, 48)
        .map((r) => r.m.id),
    ]);
    const target = destination(question);
    const hits = [];
    for (const { m, similarity } of ranking) {
      if (!candidates.has(m.id)) continue;
      const match = confidence(matchingTerms(question, m.text, words), m.text, this.model, target);
      if (!match || (options?.accept && !options.accept(m))) continue;
      const score =
        (match.literal + match.related * 0.87) / words.length + Math.max(0, similarity) * 0.12;
      const method: Hit['method'] = match.learned ? 'semantic' : 'keyword';
      hits.push({
        id: m.id,
        score,
        method,
        date: options?.order?.(m) ?? m.date,
        sample: !!m.sample,
      });
    }
    const real = hits.filter((h) => !h.sample);
    return (real.length ? real : hits)
      .sort(
        (a, b) =>
          (newest ? b.date - a.date : 0) ||
          b.score - a.score ||
          b.date - a.date ||
          a.id.localeCompare(b.id),
      )
      .slice(0, Math.min(limit, 5))
      .map(({ id, score, method }) => ({ id, score, method }));
  }
}
