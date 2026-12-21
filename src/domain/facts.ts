import { retracted } from './qualifiers.ts';
import type { Category } from './memory.ts';
import { canonical, tokens } from '../search/tokens.ts';

// Recompute facts from authoritative text. There is no extra copy of a
// person's name, relationship or address to expire after an edit.
export type Fact = {
  kind: 'relationship' | 'location' | 'preference' | 'birthday';
  key: string;
  subject: string;
  value: string;
  category: Category;
};

// Several likes can coexist. A specific attribute such as a favorite
// color or a birthday instead has a single value to review.
export function additive(f: Fact) {
  return f.kind === 'preference' && /:(?:preference|dislike)$/u.test(f.key);
}

const roles = [
  ['mother', 'mom', 'mum', 'mama', 'nanay', 'inay'],
  ['father', 'dad', 'papa', 'tatay', 'itay'],
  ['brother', 'kuya'],
  ['sister', 'ate'],
  ['sibling', 'kapatid'],
  ['partner', 'spouse', 'asawa'],
  ['wife'],
  ['husband'],
  ['daughter'],
  ['son'],
  ['grandmother', 'grandma', 'lola'],
  ['grandfather', 'grandpa', 'lolo'],
  ['best friend', 'matalik na kaibigan', 'bff'],
  ['friend', 'kaibigan'],
  ['aunt', 'tita'],
  ['uncle', 'tito'],
  ['cousin', 'pinsan'],
];
const names = new Map(roles.flatMap((row) => row.map((alias) => [alias, row[0]!] as const)));
const aliases = [...names.keys()].join('|');
const rolePattern = new RegExp('\\b(' + aliases + ')\\b', 'iu');
const person = "[\\p{L}][\\p{L}'’-]{1,39}";
const prefix = new RegExp(
  '^(?:my |ang )?(' +
    aliases +
    ')\\s+(?:(?:ko )?(?:is |ay |named |ang )?(?:si )?)(' +
    person +
    ')(?:[.,!?]|$| (?:(?:likes?|loves?|prefers?|has|is|plays?)\\b))',
  'iu',
);
const suffix = new RegExp(
  '^(?:si )?(' +
    person +
    ')\\s+(?:is my |ang |ay (?:ang )?(?:aking )?)(' +
    aliases +
    ')(?: ko)?(?:[.,!?]|$)',
  'iu',
);
export function relationQuery(text: string) {
  const role = rolePattern.exec(text)?.[1]?.toLowerCase();
  // “ate” is also an English verb.
  if (!role || (role === 'ate' && !/\b(ko|ni|si|aking|my)\s+ate\b|\bate ko\b/i.test(text))) return;
  return { role: names.get(role)!, word: role };
}

// A specific spouse link supports a broader question. The converse would
// infer a person's role from information that was never supplied.
export function matchesRole(query: { role: string; word: string }, subject: string) {
  return (
    query.role === subject ||
    (['spouse', 'asawa'].includes(query.word) && ['wife', 'husband'].includes(subject))
  );
}
export function relationship(input: string): Fact | undefined {
  const text = input.trim();
  const first = prefix.exec(text);
  const last = first ? null : suffix.exec(text);
  const role = (first?.[1] ?? last?.[2])?.toLowerCase();
  const person = first?.[2] ?? last?.[1];
  if (
    !role ||
    !person ||
    /^(?:I|You|We|They|Me|She|He|It|Siya|Ako|Your|Their|Our|Them|This|That|My|His|Her|Is|Are|The|And|At|Not|Home|Here|Away|Sick|Busy|Happy|Out|Today|Tomorrow|There|Working|Tired|Ready)$/iu.test(
      person,
    )
  )
    return;
  // A single capitalized given name only. Do not infer people from descriptions.
  if (!/^\p{Lu}/u.test(person)) return;
  const clause = text.match(/^[^.!?;\n]+[.!?]?/u)?.[0];
  if (clause && retracted(text, clause)) return;
  const key = names.get(role)!;
  return {
    kind: 'relationship',
    key: 'person:' + key,
    subject: key,
    value: person,
    category: 'People',
  };
}
export function identity(value: string) {
  return value.trim().normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').replace(/\.$/u, '');
}
function objectKey(text: string) {
  return tokens(text).map(canonical).join(' ');
}
export function fact(input: string): Fact | undefined {
  const text = input.trim().replace(/[.!]$/, '');
  const relative = relationship(text);
  if (relative) return relative;
  const parking =
    /^(?:(?:I|we) (?:just )?(?:parked|moved (?:my |the )?car)|(?:my |the )?car is (?:now )?parked|(?:ipinarada ko|naka-?park|nakaparada)(?: (?:ang |yung )?(?:kotse|sasakyan)(?: ko)?)?)\s+(?:on |in |at |sa |by |to )?(.+)/i.exec(
      text,
    );
  if (parking?.[1])
    return {
      kind: 'location',
      key: 'location:car',
      subject: 'Parking',
      value: parking[1],
      category: 'Places',
    };
  const location =
    /^(?:(?:I |we )(?:put|left|moved|keep|placed|stored|hid|stashed) )?(?:(?:the|my|our) )?([\p{L}\d'-]+(?: [\p{L}\d'-]+){0,3}?) (?:(?:is|are) )?(?:now )?(in|at|on|by|beside|next to|under|behind|inside|near|to|with) (.+)$/iu.exec(
      text,
    );
  const filipino =
    /^(?:ang |yung |iniwan ko (?:ang )?|nilagay ko (?:ang )?|inilagay ko (?:ang )?)?([\p{L}\d'-]+(?: [\p{L}\d'-]+){0,2}?) (?:ko )?(?:ay )?(?:nasa|sa) (.+)$/iu.exec(
      text,
    );
  const subject = location?.[1] ?? filipino?.[1];
  const value = location?.[3] ?? filipino?.[2];
  if (
    subject &&
    value &&
    !/\b(?:not|never|no|is|are|was|were|like|likes|loves|hindi|wala|ang|ko)\b/i.test(subject)
  ) {
    const key = objectKey(subject);
    if (
      key &&
      /^(?:(?:spare|new|old|blue|green|red|yellow|white|black|work|house|car|office|extra|front|back) )?(?:car|key|bag|bike|wallet|glasses|passport|umbrella|luggage|book|phone|charger|laptop|camera|medicine|headphones|earphones|watch|ring|tablet|package|ticket|shoe|remote|lantern|documents?|cards?|notebook|purse|suitcase|tin|file|folders?)$/.test(
        key,
      )
    )
      return {
        kind: 'location',
        key: 'location:' + key,
        subject,
        value,
        category: key === 'car' ? 'Places' : 'Things',
      };
  }
  const birthday =
    /^(?:ang )?(?:kaarawan|birthday) ni ([\p{L}][\p{L}'’-]+) (?:ay |sa )(.+)$/iu.exec(text);
  if (birthday?.[1] && birthday[2] && /^\p{Lu}/u.test(birthday[1])) {
    return {
      kind: 'birthday',
      subject: birthday[1],
      key: identity(birthday[1]) + ':birthday',
      value: birthday[2],
      category: 'People',
    };
  }
  const tl = /^(?:Gusto ni|Mahilig si|Paborito ni) ([\p{Lu}][\p{L}'’-]+) (?:ang|sa) (.+)$/iu.exec(
    text,
  );
  if (tl?.[1] && tl[2] && /^\p{Lu}/u.test(tl[1]))
    return {
      kind: 'preference',
      key: identity(tl[1]) + ':preference',
      subject: tl[1],
      value: tl[2],
      category: 'People',
    };
  const pref =
    /^([\p{Lu}][\p{L}'-]+)(?:['’]s (?:favou?rite )?([\p{L}]+) is| (likes|dislikes|loves|prefers|wants)) (.+)$/u.exec(
      text,
    );
  if (
    pref?.[1] &&
    pref[4] &&
    !/^(she|he|they|we|you|it|that|this|my|our|their|your|her|his|nobody|somebody|everyone)$/iu.test(
      pref[1],
    )
  ) {
    const attribute = pref[2]?.toLowerCase() ?? (pref[3] === 'dislikes' ? 'dislike' : 'preference');
    return {
      kind: attribute === 'birthday' ? 'birthday' : 'preference',
      subject: pref[1],
      key: identity(pref[1]) + ':' + attribute,
      value: pref[4],
      category: 'People',
    };
  }
}
export function factTitle(f: Fact) {
  if (f.kind === 'relationship') return 'Your ' + f.subject;
  if (f.kind === 'location') return f.subject === 'Parking' ? f.subject : 'Location · ' + f.subject;
  return (f.kind === 'birthday' ? 'Birthday' : 'Preference') + ' · ' + f.subject;
}

// Keep the detected word as evidence, including Filipino aliases. This finds
// mentions for filters and does not itself establish a family relationship.
export function roleMentions(text: string) {
  return [...text.matchAll(new RegExp('\\b(' + aliases + ')\\b', 'giu'))].filter(
    (m) =>
      m[0].toLowerCase() !== 'ate' ||
      /(?:\b(?:ko|ni|si|aking|my)\s+ate\b|\bate ko\b)/iu.test(
        text.slice(Math.max(0, m.index - 6), m.index + 6),
      ),
  );
}
