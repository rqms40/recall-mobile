import { homeText, residenceQuery, resolveHome } from '../domain/residence.ts';
import { selectedAnswer } from './selection.ts';
import { preferenceConflict } from './contradictions.ts';
import { sharedOuting } from './outings.ts';
import { eventText, say } from './sentences.ts';
import { recapAnswer, type Recap } from './recaps.ts';
import { discussionOf } from '../domain/chronology.ts';
import { formatStamp, localDay } from '../domain/dates.ts';
import {
  additive,
  fact,
  identity,
  matchesRole,
  relationQuery,
  relationship,
} from '../domain/facts.ts';
import { usesFilipino } from '../domain/intent.ts';
import { sourceIds, type Memory, type Turn } from '../domain/memory.ts';
import { eventClause } from '../domain/metadata.ts';
import { questionBody, recentTurn } from '../domain/references.ts';
import { visitedPerson, visits } from '../domain/visits.ts';
import { readDate } from '../domain/temporal.ts';
import { period, repeated, unordered } from './resolve.ts';
import {
  asksCompany,
  asksWhen,
  axisFor,
  dateLabel,
  filterTime,
  genericTime,
  temporalReply,
  timeAnswer,
  travel,
  tripReference,
  tripsFor,
} from './temporal.ts';
import {
  birthday,
  companionNames,
  conflictingColors,
  datedClause,
  definite,
  evidenceStatements,
  favorite,
  identityQuestion,
  instruction,
  likes,
  location,
  matchingClauses,
  overview,
  personName,
  pronouns,
  sameName,
  roleDetails,
  statements,
} from './support.ts';

export type Source = { id: string; revision: number };
export type Claim = {
  text: string;
  sources: Source[];
  kind:
    | 'statement'
    | 'event'
    | 'place'
    | 'companion'
    | 'relationship'
    | 'saved'
    | 'edited'
    | 'discussed';
};
export type Response = {
  status: 'answer' | 'ambiguous' | 'unknown' | 'stale' | 'sample' | 'chat';
  claims: Claim[];
  reply?: string;
  recap?: Recap;
};
function silent(status: Response['status'], reply?: string): Response {
  return { status, claims: [], reply };
}
function claim(text: string, kind: Claim['kind'], ...notes: Memory[]): Claim {
  return { text, kind, sources: notes.map((n) => ({ id: n.id, revision: n.revision ?? 1 })) };
}
function answered(claims: Claim[]): Response {
  const unique = [...new Set(claims.map((c) => c.text))];
  if (!unique.length) return silent('unknown');
  return { status: 'answer', claims, reply: unique.join('\n') };
}
function personalAnswer(claims: Claim[], q: string) {
  const answer = answered(claims);
  if (answer.reply && favorite.test(q) && !favorite.test(answer.reply)) {
    answer.reply += usesFilipino(q)
      ? ' Hindi nakasaad kung ito ang paborito.'
      : ' Your notes don’t say whether it’s a favorite.';
  }
  return answer;
}
const uncertain = (tl: boolean) =>
  silent(
    'ambiguous',
    tl
      ? 'May magkakaibang detalye sa mga tala. Alin ang tama?'
      : 'These notes give different details. Which one is right?',
  );

export function currentEvidence(turn: Turn, notes: Memory[]) {
  const ids = sourceIds(turn);
  return (
    turn.method !== 'edited' &&
    ids.length === notes.length &&
    (!ids.length ||
      (ids.length === turn.revisions?.length &&
        notes.every(
          (n, i) =>
            n.id === ids[i] &&
            (n.revision ?? 1) === turn.revisions?.[i] &&
            !!n.sample === !!notes[0]?.sample,
        )))
  );
}

function relatedAnswer(notes: Memory[], q: string, tl: boolean) {
  const alias = relationQuery(q);
  const links = notes.filter((m) => {
    const role = relationship(m.text);
    return role && (!alias || matchesRole(alias, role.subject));
  });
  const link = links[0];
  const person = link && relationship(link.text);

  if (person && links.some((m) => !sameName(relationship(m.text)!.value, person.value)))
    return silent(
      'ambiguous',
      tl ? 'Sino sa kanila ang tinutukoy mo?' : 'Which person did you mean?',
    );
  if (alias && overview.test(q) && !identityQuestion.test(q)) {
    const details: Claim[] = [];
    if (link) details.push(claim(say(statements(link.text)[0]!), 'relationship', link));
    for (const m of notes) {
      for (const d of roleDetails(m, q, alias.role, person?.value)) {
        const text = d.outing ? eventText(m, d.sentence) : say(d.sentence);
        if (text)
          details.push(
            claim(text, 'relationship', m, ...(d.named && link && link !== m ? [link] : [])),
          );
      }
    }
    return conflicting(notes, q) ? uncertain(tl) : answered(details);
  }
  if (!link || !person) return silent('unknown');
  if (!alias && !pronouns.test(q)) return silent('unknown');
  const name = person.value;
  const details: Claim[] = [];
  if (identityQuestion.test(q) || overview.test(q))
    details.push(claim(say(statements(link.text)[0]!), 'relationship', link));
  if (identityQuestion.test(q)) return answered(details);
  const expanded = alias
    ? q.replace(new RegExp('\\b' + alias.word + '\\b', 'i'), name)
    : q.replace(pronouns, name);
  for (const m of notes) {
    if (
      m === link &&
      likes.test(m.text) &&
      likes.test(q) &&
      /\b(?:likes?|prefers?|loves?)\b/iu.test(m.text) &&
      definite(m.text)
    ) {
      const phrase = statements(m.text)[0]!;
      const text = phrase.slice(phrase.indexOf(name));
      if (matchingClauses({ ...m, text }, expanded).length)
        details.push(claim(say(text), 'relationship', link));
    }
    if (m === link) continue;
    for (const s of evidenceStatements(m, expanded)) {
      const f = fact(s);
      if (
        !definite(s) ||
        !f ||
        (f.kind !== 'preference' && f.kind !== 'birthday') ||
        !sameName(f.subject, name)
      )
        continue;
      if (!overview.test(q) && !matchingClauses(m, expanded).includes(s)) continue;
      details.push(claim(say(s), 'relationship', m, link));
    }
  }
  if (conflicting(notes, q)) return uncertain(tl);
  return personalAnswer(details, q);
}
function conflicting(notes: Memory[], q: string) {
  if (preferenceConflict(q, notes)) return true;
  if (notes.some((n) => conflictingColors(n, q))) return true;
  const seen = new Map<string, string>();
  for (const n of notes)
    for (const s of evidenceStatements(n, q)) {
      const f = fact(s);
      if (!f || !definite(s)) continue;
      // Multiple likes are additive. A specific birthday, favorite or
      // unqualified position instead requires clarification when values differ.
      if (additive(f)) continue;
      if (f.kind === 'location' && !location.test(q)) continue;
      if (f.kind === 'birthday' && !birthday.test(q) && !overview.test(q)) continue;
      if (seen.has(f.key) && seen.get(f.key) !== identity(f.value)) return true;
      seen.set(f.key, identity(f.value));
    }
  return false;
}

function noteList(turn: Turn, q: string, notes: Memory[], history: Turn[]) {
  const axis = axisFor(q);
  const selected = readDate(q, turn.local?.day ?? localDay(turn.date));
  const range = selected.kind === 'date' ? selected.event : undefined;
  const claims: Claim[] = [];
  for (const n of notes) {
    if (axis === 'happened' && n.event) {
      for (const s of evidenceStatements(n, q)) {
        if (!eventClause(s) || !datedClause(n, s)) continue;
        const text = eventText(n, s);
        if (text) claims.push(claim(text, 'event', n));
      }
      continue;
    }
    const source = axis === 'discussed' ? discussionOf(history, n.id, turn.date, range) : undefined;
    if (axis === 'discussed' && !source) continue;
    const text = statements(n.text)
      .filter((s) => !instruction(s))
      .slice(0, 2)
      .join(' ');
    if (!text) continue;
    const stamp = source
      ? { at: source.date, ...source.local }
      : axis === 'edited'
        ? n.edited
        : axis === 'saved'
          ? n.created
          : undefined;
    const label =
      axis === 'discussed'
        ? 'You told me'
        : axis === 'edited'
          ? 'You edited'
          : axis === 'saved'
            ? 'You saved'
            : 'Your note';
    const prefix = stamp ? label + ' · ' + formatStamp(stamp) + '\n' : '';
    claims.push(claim(prefix + '“' + text + '”', axis === 'happened' ? 'statement' : axis, n));
  }
  return answered(claims);
}

function missing(turn: Turn, tl: boolean) {
  const q = turn.question!;
  if (turn.method === 'filtered')
    return silent(
      'unknown',
      tl
        ? 'Wala akong nakitang tugma sa napiling mga tala.'
        : 'I couldn’t find that in the selected memories.',
    );
  if (turn.method === 'context' && pronouns.test(q))
    return silent(
      'unknown',
      birthday.test(q)
        ? tl
          ? 'Wala akong nakitang kaarawan niya sa mga tala mo.'
          : 'I couldn’t find their birthday in your notes.'
        : tl
          ? 'Wala akong nakitang ganitong detalye.'
          : 'I don’t have that detail for them.',
    );
  if (pronouns.test(q) && !asksCompany(q))
    return silent('ambiguous', tl ? 'Sino ang tinutukoy mo?' : 'Who did you mean?');
  if (/\b(?:brand|tatak)\b/iu.test(q))
    return silent(
      'unknown',
      tl ? 'Wala akong nakitang tatak sa mga tala mo.' : 'I couldn’t find a brand in your notes.',
    );
  const fallback = temporalReply(turn, []);
  return silent(fallback?.includes('?') ? 'ambiguous' : 'unknown', fallback);
}

export function response(turn: Turn, notes: Memory[], history: Turn[]): Response {
  const input = turn.question;
  if (!input) return silent('chat', temporalReply(turn, notes));
  if (!currentEvidence(turn, notes)) return silent('stale');
  if (notes[0]?.sample) return silent('sample');
  const q = questionBody(input);
  const tl = usesFilipino(q);
  const day = turn.local?.day ?? localDay(turn.date);
  if (turn.method === 'recap') return recapAnswer(q, day, turn.date, notes);
  const home = residenceQuery(q);
  if (home) {
    const i = history.findIndex((t) => t.id === turn.id);
    const prior = recentTurn(i < 0 ? history : history.slice(0, i), turn.chat);
    const result = resolveHome(home, notes, prior);
    if (result.status === 'ambiguous')
      return result.person
        ? silent('ambiguous', tl ? 'Sino ang tinutukoy mo?' : 'Which person did you mean?')
        : uncertain(tl);
    if (!result.detail || result.notes.length !== notes.length)
      return silent(
        'unknown',
        tl
          ? 'Wala akong nakitang ganitong detalye sa mga tala mo.'
          : 'I couldn’t confirm that from your notes.',
      );
    return answered([claim(homeText(result.detail, tl), 'place', ...notes)]);
  }
  if (!notes.length) return missing(turn, tl);
  if (turn.method === 'filtered') return selectedAnswer(turn, q, notes, day);
  const date = readDate(q, day);
  if (date.kind === 'ambiguous') return silent('ambiguous', temporalReply(turn, []));
  const range = date.kind === 'date' ? date.event : undefined;
  const bare = date.kind === 'date' ? date.rest : unordered(q);
  const axis = axisFor(q);
  if (turn.method === 'relationship') {
    const outing = sharedOuting(notes, bare, range, turn.date, day);
    if (outing?.ambiguous) return uncertain(tl);
    if (outing)
      return answered(
        outing.details.flatMap(({ event, sentence, link }) => {
          const text = eventText(event, sentence);
          return text ? [claim(text, 'event', event, ...(link ? [link] : []))] : [];
        }),
      );
  }
  if (
    date.kind === 'date' &&
    filterTime({ memories: notes, turns: history }, q, bare, date.event, turn.date, day).length !==
      notes.length
  )
    return silent('unknown');
  if (turn.method === 'relationship') return relatedAnswer(notes, bare, tl);
  if (asksCompany(bare)) {
    const claims = notes.flatMap((m) => {
      const names = companionNames(m, bare, !!range).map((c) => c.text.replace(/^my /iu, 'your '));
      if (!names.length) return [];
      const text = tl
        ? 'Kasama mo ' +
          names
            .map((name) =>
              name.startsWith('your ')
                ? 'ang ' + name.slice(5) + ' mo'
                : / ko$/iu.test(name)
                  ? 'ang ' + name.replace(/ ko$/iu, ' mo')
                  : 'si ' + name,
            )
            .join(' at ')
        : 'You were with ' + names.join(' and ');
      return [claim(text + '.', 'companion', m)];
    });
    return claims.length
      ? answered(claims)
      : silent(
          'unknown',
          tl ? 'Walang nakatalang kasama.' : 'The note doesn’t say who came with you.',
        );
  }
  if (asksWhen(q) && axis !== 'happened') {
    if (notes.length > 1)
      return silent(
        'ambiguous',
        tl ? 'Aling tala ang tinutukoy mo?' : 'Which memory did you mean?',
      );
    const n = notes[0]!;
    if (tripReference(bare)) {
      if (turn.method !== 'context' || visits(n.text).length !== 1) return silent('unknown');
    } else if (!genericTime(bare) && !matchingClauses(n, bare).length) return silent('unknown');
    const answer = timeAnswer(n, turn, history, range);
    const known =
      axis === 'discussed'
        ? discussionOf(history, n.id, turn.date, range)
        : axis === 'saved'
          ? n.created
          : n.edited;
    if (!answer || !known) return silent('unknown', answer);
    return answered([claim(answer, axis, n)]);
  }
  if (range && genericTime(bare)) return noteList(turn, q, notes, history);
  if (axis === 'happened' && (travel(bare) || repeated.test(q))) {
    const claims: Claim[] = [];
    for (const m of [...notes].sort((a, b) =>
      (b.event?.start ?? '').localeCompare(a.event?.start ?? ''),
    )) {
      if (m.event && m.event.start > day) continue;
      const trips = tripsFor(m, bare).filter((t) => !range || t.dated);
      if (trips.length > 1)
        return silent('ambiguous', 'Which of the places in this memory did you mean?');
      const trip = trips[0];
      if (!trip) continue;
      const date = trip.dated && m.event ? dateLabel(m.event, true, tl) : undefined;
      if (asksWhen(q) && !date) {
        if (notes.length === 1)
          return silent(
            'unknown',
            'You mentioned visiting ' + trip.place + ', but I don’t have the date.',
          );
        continue;
      }
      if (
        visitedPerson(trip.place) ||
        /\b(?:my|our|me|us|mine|ours|aking|ko|namin)\b/iu.test(trip.place) ||
        /\b(?:drove|flew|walked|rode|stayed)\b/iu.test(trip.evidence)
      ) {
        const text = eventText(m, trip.evidence);
        if (text) claims.push(claim(text, 'event', m));
        continue;
      }
      const text = tl
        ? 'Pumunta ka sa ' +
          trip.place.replace(/^(?:a|an|the) /iu, '') +
          (date ? (m.event?.approximate ? ' ' : ' noong ') + date : '') +
          '.'
        : 'You went to ' +
          trip.place +
          (date ? (m.event?.approximate ? ' ' : ' on ') + date : '') +
          '.';
      claims.push(claim(text, 'place', m));
    }
    if (claims.length || !repeated.test(q)) return answered(claims);
  }
  if (conflicting(notes, q)) return uncertain(tl);
  const claims: Claim[] = [];
  for (const m of notes) {
    let query = bare;
    if (pronouns.test(query) && personName(m)) query = query.replace(pronouns, personName(m)!);
    if (
      (turn.method === 'context' || period(q)) &&
      /\b(?:it|that|iyon|ito|yun)\b/iu.test(query) &&
      location.test(query) &&
      !matchingClauses(m, query).length
    ) {
      const f = fact(m.text);
      if (f?.kind === 'location') query = f.subject;
    }
    const selected = matchingClauses(m, query, axis === 'happened' && !!range && !!m.event, q);
    if (asksWhen(q) && !birthday.test(q) && !likes.test(q)) {
      if (
        (selected.length || genericTime(bare) || repeated.test(q)) &&
        m.event &&
        m.event.start <= day &&
        (!selected.length || selected.some((s) => datedClause(m, s)))
      )
        claims.push(claim('That was ' + dateLabel(m.event) + '.', 'event', m));
      continue;
    }
    for (const s of selected) {
      if (range && axis === 'happened' && !m.event && m.created) {
        claims.push(
          claim(
            'Your note saved on ' +
              formatStamp(m.created) +
              ' says “' +
              s +
              '” It doesn’t give an event date.',
            'saved',
            m,
          ),
        );
        continue;
      }
      const text = eventText(m, s);
      if (text) claims.push(claim(text, m.event ? 'event' : 'statement', m));
    }
  }
  if (!claims.length)
    return silent('unknown', asksWhen(q) ? 'I don’t have a date for that.' : undefined);
  if (
    !period(q) &&
    !range &&
    (location.test(q) ||
      favorite.test(q) ||
      birthday.test(q) ||
      /\b(?:color|colour|kulay|number|address|code|pin|password|email|serial|numero|tirahan)\b/iu.test(
        q,
      )) &&
    new Set(claims.map((c) => identity(c.text))).size > 1
  )
    return uncertain(tl);
  return personalAnswer(claims, q);
}
