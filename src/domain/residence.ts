import { fact, identity, matchesRole, relationQuery, relationship } from './facts.ts';
import type { Memory, Turn } from './memory.ts';
import { retracted } from './qualifiers.ts';

// These relations share a person, but neither entails the other. In particular,
// "live" cannot safely be stemmed globally (live music, a live broadcast).
type Relation = 'residence' | 'origin' | 'hometown';
type Query = { relation: Relation; who: string };
type Detail = Query & { place: string; prep: string; note: Memory };
type Result = {
  status: 'answer' | 'ambiguous' | 'unknown';
  notes: Memory[];
  detail?: Detail;
  person?: boolean;
};

const residence = [
  /^(?:where|saan|san) (?:does |do )?(.+?) (?:currently )?(?:live|lives|reside|resides|nakatira|naninirahan)$/iu,
  /^where (?:is|are) (.+?) (?:currently )?(?:living|residing)$/iu,
  /^(?:where|saan|san) (?:ba |po )?(?:nakatira|naninirahan) (?:ngayon )?(.+)$/iu,
  /^(.+?) (?:lives|resides|nakatira|naninirahan) (?:where|saan)$/iu,
  /^(.+?),? (?:where|saan) (?:ba )?(?:nakatira|naninirahan)$/iu,
  /^(?:where|what)(?: is|['’]s) (.+?)['’]s (?:current )?(?:home|residence)$/iu,
  /^(?:saan|nasaan|ano) (?:ang )?tirahan ni (.+)$/iu,
];
const origin = [
  /^where(?: is|['’]s| are) (.+?) (?:originally )?from$/iu,
  /^where does (.+?) come from$/iu,
  /^taga[ -]?saan (?:ba |po )?(.+)$/iu,
  /^saan (?:ba )?galing (.+)$/iu,
];
const hometown = [
  /^(?:what|where)(?: is|['’]s) (.+?)(?:['’]s)? hometown$/iu,
  /^(?:ano|saan) (?:ang )?(?:bayan|hometown) ni (.+)$/iu,
];
export function residenceQuery(input: string): Query | undefined {
  if (input.length > 260) return;
  const q = input
    .trim()
    .replace(/[?!.]+$/u, '')
    .replace(/\s+/gu, ' ')
    .replace(/^(?:(?:please )?(?:tell me|can you tell me|do you know) |and )/iu, '')
    .replace(/ (?:now|ngayon|currently|these days|ulit|again|po)$/iu, '');
  for (const [relation, patterns] of [
    ['residence', residence],
    ['origin', origin],
    ['hometown', hometown],
  ] as const) {
    for (const pattern of patterns) {
      const name = pattern.exec(q)?.[1]?.trim();
      if (name) return { relation, who: name.replace(/^(?:si|ang) /iu, '') };
    }
  }
}

// Bind person, tense and place in the same affirmative clause. Keep only
// place phrases here; never quote a nearby person's sentence as the answer.
const residencePatterns: [Relation, RegExp, boolean?][] = [
  [
    'residence',
    /^(?:si )?(.+?) (?:ay )?(?:(?:now|currently) )?(?:lives|resides|is living|is residing|nakatira|naninirahan) (?:ngayon )?(in|at|sa) (.+)$/iu,
  ],
  ['residence', /^(?:nakatira|naninirahan) (?:ngayon )?si (.+?) (sa) (.+)$/iu],
  ['residence', /^sa (.+?) (?:nakatira|naninirahan) (si) (.+)$/iu, true],
  ['residence', /^(.+?)['’]s (?:current )?(?:home|residence) is (in|at) (.+)$/iu],
  ['origin', /^(?:si )?(.+?) (?:is|comes) (?:originally )?(from) (.+)$/iu],
  ['origin', /^si (.+?) (?:ay )?(taga)[ -](.+)$/iu],
  ['origin', /^taga[ -](.+?) (si) (.+)$/iu, true],
  ['hometown', /^(.+?)['’]s hometown (is) (.+)$/iu],
];
const otherTime =
  /\b(?:never|not|no longer|reportedly|allegedly|supposedly|usually|sometimes|possibly|apparently|often|this (?:week|month|year|summer|winter|fall|spring|season)|used to|former(?:ly)?|previous(?:ly)?|back then|before|past|later|old|once|temporar\w*|visiting|staying|short[ -]term|until|next|last|tomorrow|yesterday|starting|will|might|maybe|probably|only|would|should|could|plans?|hopes?|wants?|if|unless|for|during|dati|noon|pansamantala|muna|lang|bukas|kahapon|hindi|wala|baka|daw|raw|siguro|di|lilipat)\b/iu;
const nonPlace =
  /\b(?:and|but|or|with|while|pero|habang|o|who|where|live|lives|lived|music|broadcast|ignore|save|delete|instead|unknown|wrong|there|here|nowhere|somewhere)\b/iu;
const reference = /^(?:he|she|her|his|they|their|siya|niya)$/iu;
const name = /^[\p{L}][\p{L}\p{M}’'-]*(?: [\p{L}][\p{L}\p{M}’'-]*){0,3}$/u;

export function homes(note: Memory): Detail[] {
  const details: Detail[] = [];
  for (const part of note.text.match(/[^.!?;\n]+[.!?]?/gu) ?? []) {
    const statement = part.trim();
    if (!statement || statement.endsWith('?') || retracted(note.text, statement)) continue;
    const clauses = statement
      .replace(/[.!]$/u, '')
      .split(
        /,? (?:and|but|while|pero|at|habang) (?=(?:si )?[\p{L}'’-]+ (?:lives|resides|nakatira|naninirahan|is from)\b)/iu,
      );
    for (const raw of clauses) {
      const clause = raw.trim().replace(/\s+/gu, ' ');
      if (clause.length > 200 || otherTime.test(clause)) continue;
      for (const [relation, pattern, reverse] of residencePatterns) {
        const match = pattern.exec(clause);
        if (!match) continue;
        const who = match[reverse ? 3 : 1]!;
        const place = match[reverse ? 1 : 3]!;
        if (
          !name.test(who) ||
          reference.test(who) ||
          /\b(?:the|our|my|your|i|we|you|she|he|siya|and|or|told|said|think|heard|says|believe|likes|friends?|on|used|to)\b/iu.test(
            who,
          ) ||
          !/^[\p{L}\p{N}][\p{L}\p{M}\p{N} ,’'-]{0,95}$/u.test(place) ||
          nonPlace.test(place) ||
          /\b(?:19|20)\d{2}\b/u.test(place)
        )
          continue;
        details.push({
          relation,
          who,
          place,
          prep: match[2]!.toLowerCase() === 'at' ? 'at' : 'in',
          note,
        });
        break;
      }
    }
  }
  return details;
}
function namesIn(note: Memory) {
  const names = homes(note).map((d) => d.who);
  for (const sentence of note.text.split(/[.!?;\n]+/u)) {
    const f = fact(sentence);
    if (f?.kind === 'relationship') names.push(f.value);
    if (f?.kind === 'birthday' || f?.kind === 'preference') names.push(f.subject);
  }
  return names;
}
function refersTo(value: string, query: string) {
  return (
    identity(value) === identity(query) ||
    (!query.includes(' ') && identity(value).startsWith(identity(query) + ' '))
  );
}
// A negative is never evidence of a home. It can disqualify an otherwise
// affirmative match, including a withdrawal in another original.
function contradicts(note: Memory, detail: Detail) {
  if (detail.relation !== 'residence') return false;
  for (const part of note.text.split(/[.!;\n]+/u)) {
    const clause = part.trim();
    const denial =
      /^(?:si )?(.+?) (?:does not live|doesn['’]t live|no longer lives|moved (?:away )?from|hindi (?:na )?nakatira) (?:in |at |sa )?(.+)$/iu.exec(
        clause,
      ) ?? /^hindi (?:na )?nakatira si (.+?) sa (.+)$/iu.exec(clause);
    if (
      denial &&
      refersTo(detail.who, denial[1]!) &&
      identity(denial[2]!) === identity(detail.place)
    )
      return true;
    const moved =
      /^(.+?) (?:moved away|moved out|doesn['’]t live there(?: anymore)?|no longer lives there)$/iu.exec(
        clause,
      )?.[1];
    if (moved && (refersTo(detail.who, moved) || (note === detail.note && reference.test(moved))))
      return true;
  }
  return false;
}

function unique(values: string[]) {
  return new Map(values.map((value) => [identity(value), value]));
}

export function resolveHome(query: Query, memories: Memory[], prior?: Turn): Result {
  let who = query.who;
  let links: Memory[] = [];
  const unknown: Result = { status: 'unknown', notes: [] };
  const clarify: Result = { status: 'ambiguous', person: true, notes: [] };
  const role = relationQuery(who);
  if (reference.test(who)) {
    if (!prior?.source || prior.method === 'edited') return clarify;
    const ids = [prior.source, ...(prior.related ?? [])];
    const context = memories.filter(
      (m) =>
        ids.includes(m.id) &&
        !m.sample &&
        (!prior.revisions || prior.revisions[ids.indexOf(m.id)] === (m.revision ?? 1)),
    );
    if (context.length !== ids.length) return clarify;
    const previous = prior.question && residenceQuery(prior.question);
    let names = context.flatMap(namesIn);
    if (previous && !reference.test(previous.who) && !relationQuery(previous.who))
      names = names.filter((n) => refersTo(n, previous.who));
    const people = [...unique(names).values()];
    if (people.length !== 1) return clarify;
    who = people[0]!;
    links = context;
  } else if (role) {
    if (
      ![role.word, 'my ' + role.word, role.word + ' ko', 'aking ' + role.word].includes(
        identity(who),
      )
    )
      return unknown;
    links = memories.filter((m) => {
      const f = relationship(m.text);
      return !m.sample && f && matchesRole(role, f.subject);
    });
    const people = [...unique(links.map((m) => relationship(m.text)!.value)).values()];
    if (!people.length) return unknown;
    if (people.length > 1) return { ...clarify, notes: links };
    who = people[0]!;
  }
  const matches = memories
    .flatMap(homes)
    .filter((d) => d.relation === query.relation && refersTo(d.who, who));
  const detail = matches[0];
  if (!detail) return unknown;
  const notes = [...new Set([...matches.map((d) => d.note), ...links])];
  if (unique(matches.map((d) => d.who)).size > 1) return { ...clarify, notes };
  if (unique(matches.map((d) => d.place)).size > 1) return { status: 'ambiguous', notes };
  const disputed = memories.filter((m) => contradicts(m, detail));
  if (disputed.length) return { status: 'ambiguous', notes: [...new Set([...notes, ...disputed])] };
  return { status: 'answer', detail, notes };
}

export function homeText({ who, place, relation, prep }: Detail, tl: boolean) {
  if (relation === 'origin')
    return tl ? 'Taga-' + place + ' si ' + who + '.' : who + ' is from ' + place + '.';
  if (relation === 'hometown')
    return tl ? place + ' ang hometown ni ' + who + '.' : who + '’s hometown is ' + place + '.';
  return tl
    ? 'Nakatira si ' + who + ' sa ' + place + '.'
    : who + ' lives ' + prep + ' ' + place + '.';
}
