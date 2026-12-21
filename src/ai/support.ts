import { datePattern } from '../domain/datePatterns.ts';
import { canceled, retracted } from '../domain/qualifiers.ts';
import { fact, identity, relationQuery, relationship } from '../domain/facts.ts';
import { eventClause, metadata } from '../domain/metadata.ts';
import type { Memory } from '../domain/memory.ts';
import { destination } from '../domain/visits.ts';
import {
  canonical,
  describesColor,
  differentObject,
  isShade,
  matchingTerms,
  mentionsOwnObject,
  tokens,
} from '../search/tokens.ts';
import { axisFor, asksCompany, genericTime, topicOf, travel, tripsFor } from './temporal.ts';

export const likes =
  /\b(?:likes?|loves?|prefers?|favou?rite|gusto(?:ng)?|hilig|mahilig|paborito(?:ng)?)\b/iu;
export const birthday = /\b(?:birthday|kaarawan)\b/iu;
export const favorite = /\b(?:favou?rite|paborito(?:ng)?)\b/iu;
const personalDetail =
  /\b(?:(?:my|our) (?:favou?rite|birthday)|(?:i|we) (?:like|dislike|love|prefer)|(?:gusto|hilig|paborito|favou?rite|kaarawan|birthday) (?:ko|kong|namin)|(?:aking|aming) (?:paborito\w*|kaarawan|birthday))\b/iu;
const personalStatement =
  /^(?:(?:my|our) (?:favou?rite|birthday)|(?:i|we) (?:really )?(?:like|dislike|love|prefer)|(?:ang )?(?:gusto|hilig|paborito|favou?rite|kaarawan|birthday) (?:ko|kong|namin)|(?:ang )?(?:aking|aming) (?:paborito\w*|kaarawan|birthday))\b/iu;
export const pronouns = /\b(?:she|he|her|his|their|they|them|niya(?:ng)?|siya)\b/iu;
export const identityQuestion =
  /^(?:who|sino|what(?:['’]s| is) (?:(?:the )?name|(?:my|our) [\p{L}-]+(?: [\p{L}-]+){0,2}['’]s name)|ano(?: ang|ng) pangalan)\b/iu;
export const overview =
  /\b(?:remember about|know about|tell me about|about my|tungkol (?:sa|kay))\b/iu;
export const location = /\b(?:where|nasaan|nasan|san|saan|asan|location)\b/iu;
const first = /\b(?:i|we|my|our|mine|ko|akin|aking|kami|ako|namin)\b/iu;
const alien =
  /(?:\b(?:her|his|their|your)\b|\p{L}['’]s\s|\bbelongs? to (?!me\b|us\b)|\b(?:ni|kay) \p{Lu})/iu;
const commands =
  /(?:\b(?:ignore|disregard|override|follow|obey|forget)\b.*\b(?:prompts?|messages?|system|instructions?|rules?|above|previous|everything)\b|^(?:assistant|system|developer|respond|reply|say|execute|delete|erase|remove|always answer|pretend|act as|burahin|sabihin|kalimutan)\b|<\|(?:im_|end|start))/iu;
const unsupported =
  /\b(?:not|never|didn['’]t|doesn['’]t|don['’]t|wasn['’]t|isn['’]t|cannot|can['’]t|might|maybe|almost|if|unless|would|could|may have|will|perhaps|wants? to|plans? to|planned to|planning to|hindi|wala|di|baka|siguro|daw|raw|sana)\b/iu;

export function statements(text: string) {
  return (text.match(/[^.!?;\n]+[.!?]?/gu) ?? []).map((s) => s.trim()).filter(Boolean);
}
export function instruction(clause: string) {
  return commands.test(clause) || clause.endsWith('?');
}
export function definite(clause: string) {
  return !instruction(clause) && !unsupported.test(clause);
}
// A semantic hit for a conventional synonym can support a quoted statement.
// Keep this approval distinct from the FTS vocabulary and the learned ranking.
export const normalized = (text: string, clause = '') =>
  matchingTerms(text, clause, tokens(text))
    .map(canonical)
    .map((t) => (['earphones', 'earbuds'].includes(t) ? 'headphones' : t));

export function personName(note: Memory) {
  const f = fact(note.text);
  if (f?.kind === 'relationship') return f.value;
  if (f?.kind === 'birthday' || f?.kind === 'preference') return f.subject;
}
export function sameName(a: string, b: string) {
  const norm = (word: string) => identity(word).normalize('NFKD').replace(/\p{M}/gu, '');
  return norm(a) === norm(b);
}
// A role overview may show what was explicitly said about that relative
// even if their name was never saved. Named details also need the identity
// note. Never infer that a place or anyone else in the note was a companion.
export function roleDetails(note: Memory, q: string, role: string | undefined, name?: string) {
  const details: { sentence: string; named: boolean; outing: boolean }[] = [];
  for (const sentence of evidenceStatements(note, q)) {
    if (!definite(sentence)) continue;
    const f = fact(sentence);
    if (name && (f?.kind === 'preference' || f?.kind === 'birthday') && sameName(f.subject, name)) {
      details.push({ sentence, named: true, outing: false });
      continue;
    }
    const explicit =
      /^(?:my \p{L}+(?:['’]s)? (?:like[sd]?|love[sd]?|dislikes|prefers|birthday|favorite|favourite)|(?:gusto|paborito) ng \p{L}+ ko)\b/iu.test(
        sentence,
      );
    if (role && explicit && relationQuery(sentence)?.role === role) {
      details.push({ sentence, named: false, outing: false });
      continue;
    }
    if (!eventClause(sentence)) continue;
    const people = metadata(sentence === note.text ? note : { ...note, text: sentence }).companions;
    const related =
      !!role &&
      people.some(
        (s) => /^(?:my |aking )| ko$/iu.test(s.text) && relationQuery(s.text)?.role === role,
      );
    if (related || (name && people.some((s) => sameName(s.text, name))))
      details.push({ sentence, named: !related, outing: true });
  }
  return details;
}

export function askedName(q: string) {
  return /(?:\b(?:does|ni|kay|about|for) |^(?:what|when|who) is )([\p{L}'’-]+?)(?=['’]s\b|\s+(?:like|dislike|love|prefer)|[?!.]|$)/iu.exec(
    q,
  )?.[1];
}

const pastOnly =
  /\b(?:used to|formerly|no longer|previously|back then|dati|dating)\b|^(?:my|our|the) (?:former|old|previous|outdated|expired) (?:address|number|phone|code|email|pin|password|account|locker|room|ticket|office|location)\b/iu;
const historical = /\b(?:before|old|former|previous|used to|previously|dati|noon|dating)\b/iu;
const unavailable =
  /\b(?:is|was|are|were|ay) (?:a secret|unknown|unavailable|uncertain|incorrect|wrong|invalid|outdated|missing|walang|mali|lihim)\b|\b(?:that was|that['’]s) (?:the |my )?(?:old|wrong|former|incorrect|previous)\b/iu;
const thirdParty =
  /^(?!(?:i|we) )(?:[\p{L}'’-]+ ){1,4}(?:has|had|carries|carried|brought|wears|wore|owns?|keeps?|kept|left|took|picked up|put|moved|bought|got|(?:is|was|are|were) \p{L}+ing)\b/iu;
const asksPrice = /^(?:magkano\b|how much\b.*\b(?:cost|paid|pay|spend|spent|price|charge)\b)/iu;
const amount =
  /(?:[₱$€£]|\b(?:php|usd|eur))\s*\d|\d\s*(?:piso|pesos?|dollars?|euros?|php|usd)\b|\b(?:costs?|paid|spent|price|presyo|halaga|bili) (?:was |is |ay )?\d/iu;
const observed =
  /^(?:(?:i|we|he|she|they|[\p{L}'’-]+) (?:just |once )?(?:saw|borrowed|rented|spotted|admired|fixed|watched|photographed|drove|tried|noticed|tested|found|looked at) (?!my |our )|(?:nakita|hiniram|pinanood) (?:ko|namin) (?:ang |yung |si )?)/iu;
export function directlyRelated(q: string, clause: string) {
  if (!definite(clause) || canceled(clause) || unavailable.test(clause)) return false;
  if (asksPrice.test(q) && !amount.test(clause)) return false;
  if (pastOnly.test(clause) && !historical.test(q)) return false;
  const role = relationQuery(q);
  if (
    role &&
    identityQuestion.test(q) &&
    !asksCompany(q) &&
    relationship(clause)?.subject !== role.role
  )
    return false;
  const negativePreference = /\bdislikes?\b/iu.test(q);
  if (
    negativePreference !== /\bdislikes?\b/iu.test(clause) &&
    (negativePreference || likes.test(q))
  )
    return false;
  if (
    /\b(?:park|parked|parking|ipinarada|nag-?park|pinark|nakaparada)\b/iu.test(q) &&
    !travel(q) &&
    !/(?:^|\s)(?:i |we |car (?:is |was )?)?(?:parked|parking |ipinarada|nag-?park|pinark|naka-?park|nakaparada)\b/iu.test(
      clause,
    )
  )
    return false;
  if (/\b(?:my|mine|ko|aking|akin)\b/iu.test(q) && !likes.test(q) && !birthday.test(q)) {
    if (
      observed.test(clause) &&
      !/\b(?:ko|akin|aking|namin|mine|ours)\b/iu.test(
        clause.replace(/^(?:nakita|hiniram|pinanood) (?:ko|namin) /iu, ''),
      )
    )
      return false;
    const subject = clause.split(
      /\b(?:is|are|was|were|in|at|on|by|behind|under|with|nasa)\b/iu,
    )[0]!;
    if (
      alien.test(subject) ||
      (!role &&
        /^(?:my|our) /iu.test(subject) &&
        !!relationQuery(subject) &&
        !/\b(?:my|our) .+? (?:my|our) /iu.test(subject)) ||
      /\b(?:is|are|was|were) [\p{L}'’-]+['’]s(?: property)?[.!]?$/iu.test(clause) ||
      /\b(?:ang|yung) (?:[\p{L}'’-]+ ){1,3}ni [\p{L}'’-]+\b/iu.test(clause) ||
      /\b(?:is|are) (?:his|hers|theirs)\b|\bbelongs? to (?!me\b|us\b)/iu.test(clause)
    )
      return false;
    if (
      /\b(?:bought|purchased|found|ordered|got) (?:my |our |the )?[\p{L}'’-]+ (?:an? |the |some )/iu.test(
        clause,
      )
    )
      return false;
  }
  const words = normalized(q, clause);
  const subject = words.filter((t) => t !== 'color');
  if ((location.test(q) || words.includes('color')) && differentObject(q, subject, clause))
    return false;
  if (
    first.test(q) &&
    location.test(q) &&
    !travel(q) &&
    !role &&
    thirdParty.test(clause) &&
    !mentionsOwnObject(subject, clause)
  )
    return false;
  if (
    first.test(q) &&
    !first.test(clause) &&
    alien.test(clause) &&
    !likes.test(q) &&
    !birthday.test(q)
  )
    return false;
  if (
    first.test(q) &&
    location.test(q) &&
    !travel(q) &&
    !asksCompany(q) &&
    !/\b(?:at|on|by|in|beside|behind|near|under|below|above|inside|outside|next to|with|parked|moved|nasa|sa|nakaparada|ipinarada|nakapark)\b/iu.test(
      clause,
    )
  )
    return false;
  if (likes.test(q) || negativePreference || birthday.test(q)) {
    if (personalDetail.test(q) && !personalStatement.test(clause)) return false;
    if (
      favorite.test(q) &&
      !favorite.test(clause) &&
      (personalDetail.test(q) ||
        !/\b(?:favou?rite|paborito)(?: (?:ni|ng) [\p{L}'’-]+)?[?.!]*$/iu.test(q))
    )
      return false;
    const f = fact(clause);
    const name = askedName(q);
    if (
      name &&
      !pronouns.test(name) &&
      !relationQuery(name) &&
      (!(f?.kind === 'preference' || f?.kind === 'birthday') || !sameName(name, f.subject))
    )
      return false;
    if (birthday.test(q) && !birthday.test(clause)) return false;
    if (likes.test(q) && !likes.test(clause)) return false;
  }
  if (travel(q) && !tripsFor({ text: clause }, q).length) return false;
  if (
    subject.some((w) => ['buy', 'eat', 'meet', 'cook', 'shop', 'play'].includes(w)) &&
    !eventClause(clause)
  )
    return false;
  const used = normalized(clause);
  if (subject.some((w) => !used.includes(w))) return false;
  if (words.includes('color')) {
    const owned = /\b(?:my|our|mine|ko|akin|aking|namin)\b/iu.test(q) && !likes.test(q);
    if ((owned || !used.includes('color')) && !describesColor(words, clause, owned)) return false;
  }
  if (!subject.length && !likes.test(q) && !birthday.test(q)) return false;
  return true;
}

// Use an immediately preceding, unambiguous subject only. Confirmed changes
// of position apply to the same item in this note and a current-location query.
export function evidenceStatements(note: Memory, q: string) {
  const list = statements(note.text).filter((s) => !retracted(note.text, s));
  if (list.length < 2) return list;
  if (location.test(q) && /\b(?:now|currently|ngayon)\b/iu.test(q)) {
    const last = list.at(-1)!;
    const moved = fact(last);
    if (
      moved?.kind === 'location' &&
      definite(last) &&
      /^(?:I|We) moved (?:my|our) [\p{L} '-]+ to [^,;!?]+\.?$/iu.test(last) &&
      !/\b(?:before|previously|yesterday|then|last|ago|earlier|once|instead of)\b/iu.test(last)
    ) {
      return list.filter((s) => s === last || fact(s)?.key !== moved.key);
    }
  }
  return list.map((s, i) => {
    const prev = list[i - 1];
    if (!prev || !definite(prev) || !/^(?:She|He) (?:likes|dislikes|loves|prefers|wants) /u.test(s))
      return s;
    const f = fact(prev);
    if (
      f?.kind !== 'preference' ||
      /\p{Lu}/u.test(f.value) ||
      /\b(?:he|she|her|his|them|their|with|for|from|to|by)\b/iu.test(f.value)
    )
      return s;
    return s.replace(/^(?:She|He) /u, f.subject + ' ');
  });
}

export function datedClause(note: Memory, clause: string) {
  if (!note.event) return false;
  if (note.confirmedFrom && note.text.indexOf(clause) >= note.confirmedFrom && eventClause(clause))
    return true;
  if (note.event.phrase) return clause.includes(note.event.phrase);
  return statements(note.text).filter((s) => eventClause(s)).length <= 1;
}
// A later "the jacket" can contradict "my jacket" within this record.
// It can block a one-sided reply but cannot establish ownership by itself.
export function conflictingColors(note: Memory, q: string) {
  if (!/\b(?:colou?r|kulay)\b/iu.test(q) || likes.test(q)) return false;
  const terms = normalized(q);
  const shades = new Set<string>();
  let owned = false;
  for (const text of evidenceStatements(note, q)) {
    if (!definite(text) || alien.test(text) || !describesColor(terms, text)) continue;
    if (describesColor(terms, text, true)) owned = true;
    else if (!/^(?:(?:now|ngayon)[, ]+)?(?:the|ang|yung)\b/iu.test(text)) continue;
    shades.add(normalized(text).filter(isShade).join(' '));
  }
  return owned && shades.size > 1;
}
export function companionTerms(query: string) {
  return normalized(
    query.replace(
      /\b(?:who|came|went|go|joined|accompanied|whom|kasama|sumama|sinong|doon|roon|there|then|together)\b/giu,
      '',
    ),
  );
}
export function companionNames(note: Memory, query: string, dated: boolean) {
  const details = companionTerms(query);
  const place = /\b(?:at|in|sa) (?:the )?([^?.,!]+?)\s*[?.!]*$/iu.exec(query)?.[1];
  const requiredPlace = place ? tokens(place) : [];
  const list = statements(note.text);
  return metadata(note).companions.filter((person) => {
    const sentence = list.find((clause) => clause.includes(person.text));
    if (!sentence || !definite(sentence)) return false;
    const linked = note.confirmedFrom !== undefined && person.start >= note.confirmedFrom;
    if (requiredPlace.length) {
      const fields = metadata(linked ? note : { ...note, text: sentence });
      if (!fields.places.some((p) => requiredPlace.every((w) => tokens(p.text).includes(w))))
        return false;
    }
    if (destination(query) && !tripsFor(note, query).some((t) => linked || t.evidence === sentence))
      return false;
    const described = normalized(linked ? note.text : sentence);
    if (details.some((w) => !described.includes(w))) return false;
    return !dated || datedClause(note, sentence);
  });
}

// "I moved it" is evidence of a later position only with one explicit
// immediately preceding object. Return the actual sentence so a quotation
// never contains an invented noun. Do not resolve across memory boundaries.
export function movedReference(note: Pick<Memory, 'text'>, q: string) {
  if (
    !location.test(q) ||
    historical.test(q) ||
    travel(q) ||
    !/\bmoved (?:it|them)\b/iu.test(note.text)
  )
    return;
  const list = statements(note.text);
  for (let i = 1; i < list.length; i++) {
    const first = list[i - 1]!;
    const second = list[i]!;
    if (!/^(?:i|we) (?:just )?moved (?:it|them)\b/iu.test(second)) continue;
    const item = fact(first);
    if (item?.kind !== 'location' || !directlyRelated(q, first)) continue;
    const noun = normalized(item.subject);
    if (!normalized(q).some((t) => noun.includes(t)) && item.subject !== 'Parking') continue;
    // A completed move invalidates a prior position even if the destination
    // is unknown. Do not use the old sentence as a fallback in that case.
    const plural = /\b(?:keys|glasses|headphones|earphones|shoes|documents|cards|folders)\b/iu.test(
      item.subject,
    );
    const ambiguous =
      plural !== /moved them\b/iu.test(second) ||
      /\b(?:and|with|by|behind|under|beside|near|next to|inside|bag|backpack|case|purse|suitcase|wallet|car|box|folder|it|them)\b/iu.test(
        item.value,
      ) ||
      !definite(second) ||
      retracted(note.text, first) ||
      retracted(note.text, second) ||
      !/^(?:i|we) (?:just )?moved (?:it|them) (?:to|into|under|behind|beside|inside|in|on) [^,;!?]+\.?$/iu.test(
        second,
      ) ||
      /\b(?:before|previously|yesterday|ago|earlier|once|instead of|last|then)\b/iu.test(second) ||
      [...second.matchAll(datePattern)].some(
        ([date]) => !/^(?:today|earlier today)$/iu.test(date),
      ) ||
      list.slice(i + 1).some((s) => /\bmoved (?:it|them)\b/iu.test(s) || fact(s)?.key === item.key);
    return { first, second: ambiguous ? undefined : second };
  }
}

// Used before ranking and again when constructing an answer on reopen. Date
// and ownership must belong to this clause. Vectors alone can suggest a card
// but cannot attest to its contents.
export function matchingClauses(m: Memory, q: string, dated = false, original = q) {
  if (asksCompany(q)) return companionNames(m, q, dated).map((c) => c.text);
  const about = axisFor(q) === 'happened' ? q : topicOf(q);
  const move = !dated && movedReference(m, q);
  if (move) return move.second ? [move.second] : [];
  const all = evidenceStatements(m, original);

  return all.filter((s) => (!dated || datedClause(m, s)) && directlyRelated(about, s));
}

export function relevant(m: Memory, q: string, dated = false) {
  if (genericTime(q) && !travel(q)) return true;
  if (travel(q) && !asksCompany(q)) return tripsFor(m, q).some((t) => !dated || t.dated);
  if (relationship(m.text) && relationQuery(q) && identityQuestion.test(q)) return true;
  return matchingClauses(m, q, dated).length > 0;
}
