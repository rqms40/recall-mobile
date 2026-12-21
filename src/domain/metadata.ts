import { homes } from './residence.ts';
import { skipDatePrefix } from './datePatterns.ts';
import { canceled, retracted } from './qualifiers.ts';
import { fact, identity, roleMentions } from './facts.ts';
import type { Memory } from './memory.ts';
import { visitedPerson, visits } from './visits.ts';

export type Span = { start: number; end: number; text: string };
export type Fields = Record<
  'people' | 'companions' | 'activities' | 'places' | 'objects' | 'tags',
  Span[]
>;
const cache = new WeakMap<Memory, Fields>();
const cut =
  /\s+(?:yesterday|today|earlier|last|this|two weeks ago|kahapon|kanina|kagabi|nung|noong|with|kasama|and|at|from|for|on|para|before|after|again|then|lang|ulit|#)\b/iu;
const uncertain =
  /\b(?:never|not|no|if|unless|would|could|might|should|will|going to|want(?:ed)? to|almost|maybe|perhaps|plan(?:ned)? to|usually|sometimes|always|often|every|didn['’]t|hindi|di|baka|siguro|huwag|palagi|parang|sana|raw|daw)\b/iu;
const completed =
  /^(?:i|we)(?:['’]ve| have| had)? (?:just |already |also |recently |finally )?(?:went )?(shopping|hiking|swimming|running|camping|cycling|dancing|biking|jogging|fishing|skiing|walked|drove|ran|flew|bought|purchased|ate|drank|had|met|baked|made|prepared|repaired|fixed|painted|drew|washed|cleaned|planted|watered|mowed|built|assembled|packed|unpacked|practiced|practised|exercised|studied|slept|helped|volunteered|taught|sang|recorded|performed|knitted|sewed|worked out|cycled|jogged|hiked|camped|swam|danced|trained|woke up|saw|watched|visited|went|traveled|travelled|played|cooked|attended|worked|parked|finished|started|joined|stayed|stopped|arrived|left|moved|put|found|lost|spent|ordered|paid|received|took|read|rode|wrote|called|picked up|booked|celebrated|was at|were at|was in|were in)\b/iu;
const filipino =
  /^(pumunta|nagpunta|dumaan|nakapunta|bumisita|bumili|nag-?shopping|namili|nag-?hiking|nag-?swimming|nag-?jogging|kumain|uminom|nagkape|naglakad|naglaro|nagluto|naghanda|gumawa|nag-?bake|naghurno|naglinis|naglaba|naghugas|nagwalis|nagtanim|nagdilig|nag-?ayos|nagpinta|gumuhit|nagsulat|nagbasa|nag-?aral|nagturo|nag-?ehersisyo|nagbisikleta|tumakbo|lumangoy|natulog|gumising|sumayaw|kumanta|tumulong|nagdala|nanood|nagtrabaho|umalis|nag-?park|ipinarada|nilagay|iniwan|nakita|sumama|nagkita|nagpunta|naglibot|nakipagkita|nag-?visit)\s+(?:na )?(?:ako|ko|kami|tayo|namin)\b/iu;
const firstPerson =
  /^(?:i was with|we were with|kasama ko|kasama namin|kasama kong|kasama si|i had .+ with)\b/iu;
// A planning note can mention a future activity and participants. Keep it
// searchable as a note without attributing the activity to that day.
const planning =
  /^(?:(?:i|we) (?:just )?(?:made|wrote|drew up|prepared|created|recorded)|(?:ginawa|gumawa|nagsulat) (?:ko|ako|kami|namin)) (?:[\p{L}’-]+ ){0,4}(?:lists?|plans?|reminders?|agendas?|schedules?|lista(?:han)?|plano|paalala)\b/iu;
const stopName =
  /^(?:The|My|Last|This|A|An|Her|He|His|Their|She|It|Someone|Yesterday|Today|Them|Siya|Kahapon|Kanina|Kagabi|Noong|Kasama|Nag|Nung|Doon|Ako|Ang|Myself|Us|You|Our|And|We|Me|I|At|On|To)$/iu;
const named = /^\p{Lu}[\p{L}\p{M}'’-]{1,39}/u;
export function eventClause(text: string) {
  if (canceled(text)) return;
  const words = skipDatePrefix(text.trim());
  if (!words || words.endsWith('?') || uncertain.test(words) || planning.test(words)) return;
  const action = (completed.exec(words) ?? filipino.exec(words))?.[1];
  if (action || firstPerson.test(words) || visits(words).length) return { words, action };
}

// A revision is a new immutable note. Only cache spans on the in-memory object,
// so there is no second index of names or activities to purge on deletion.
export function metadata(memory: Memory): Fields {
  const prior = cache.get(memory);
  if (prior) return prior;
  const text = memory.text;
  const fields: Fields = {
    people: [],
    companions: [],
    activities: [],
    places: [],
    objects: [],
    tags: [],
  };
  function add(key: keyof Fields, value: string | undefined, from = 0) {
    if (
      !value ||
      value.length > 100 ||
      fields[key].some((s) => identity(s.text) === identity(value))
    )
      return;
    const start = text.indexOf(value, from);
    if (start !== -1) fields[key].push({ start, end: start + value.length, text: value });
  }
  for (const m of text.matchAll(/(?:^|[\s(,])(#[\p{L}\p{M}\d_][\p{L}\p{M}\d_-]{0,47})/gu))
    add('tags', m[1], m.index);
  for (const detail of homes(memory)) {
    add('people', detail.who);
    add('places', detail.place);
  }
  for (const m of roleMentions(text)) add('people', m[0], m.index);
  for (const sentence of text.matchAll(/[^.!?;\n]+[.!?]?/gu)) {
    const clause = sentence[0].trim();
    const at = sentence.index;
    if (retracted(text, clause)) continue;
    const item = fact(clause);
    if (item?.kind === 'relationship') add('people', item.value, at);
    else if (item?.kind === 'birthday' || item?.kind === 'preference')
      add('people', item.subject, at);
    else if (item?.kind === 'location') {
      add('objects', item.subject, at);
      add('places', item.value.split(cut)[0]?.trim(), at);
    }
    const event = eventClause(clause);
    if (!event) continue;
    const { words, action } = event;
    add('activities', action, at);
    const trip = visits(words)[0];
    if (trip && !visitedPerson(trip.place)) add('places', trip.place, at);
    else {
      const where = /\b(?:at|sa|in) (?:the )?([^.,!?;#]+)/iu
        .exec(words)?.[1]
        ?.split(cut)[0]
        ?.trim();
      if (where && !/^(?:my|his|her|their|our|the|ang|aking|mga)\b/i.test(where))
        add('places', where, at);
    }
    const object =
      /\b(?:(?:bought|purchased|ordered|lost|found|received|picked up) (?:a |my |the |some )?|bumili (?:ako|kami|tayo) ng )([^.!?,;#]+)/iu.exec(
        words,
      )?.[1];
    if (object)
      add(
        'objects',
        object
          .split(cut)[0]
          ?.split(/\s+(?:sa|ng|in)\s+/i)[0]
          ?.trim(),
        at,
      );
    if (/^(?:left|put|moved|placed|iniwan|nilagay)$/i.test(action ?? '')) continue;
    const marker = /\b(?:with|kasama(?: ko| namin)?|met|sumama ako kay) (?:ang |si |sina )?/iu.exec(
      words,
    );
    if (!marker) continue;
    const tail = words.slice(marker.index + marker[0].length);
    const role = roleMentions(tail)[0];
    if (role && /^(?:(?:my|our|aking) )?$/iu.test(tail.slice(0, role.index))) {
      const end = role.index + role[0].length;
      add('companions', tail.slice(0, end) + (/^ ko\b/iu.test(tail.slice(end)) ? ' ko' : ''), at);
    } else {
      // "Anna at Mike" uses Filipino "and". The same preposition
      // in "I met Anna at Union Station" introduces a place in English.
      const filipinoList = /^(?:kasama|sumama)/iu.test(marker[0]);
      let remaining = tail;
      while (remaining) {
        const person = named.exec(remaining)?.[0];
        if (!person || stopName.test(person)) break;
        const from = text.indexOf(tail, at) + tail.length - remaining.length;
        add('people', person, from);
        add('companions', person, from);
        const suffix = remaining.slice(person.length);
        const connector = (filipinoList ? /^\s+(?:at|and|&)\s+/iu : /^\s+(?:and|&)\s+/iu).exec(
          suffix,
        );
        if (!connector) break;
        remaining = suffix.slice(connector[0].length);
      }
    }
  }
  for (const spans of Object.values(fields)) spans.sort((a, b) => a.start - b.start);
  cache.set(memory, fields);
  return fields;
}
