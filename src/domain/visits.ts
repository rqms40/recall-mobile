import { relationQuery } from './facts.ts';
import { canceled, futureDate, retracted } from './qualifiers.ts';
import { datePattern } from './datePatterns.ts';
// A lemma match is only a candidate. Keep the speaker, action and destination
// in the same assertion. Do not join another person's trip to a matching name.
const completed =
  /^(?:(?:i|we)(?:['’]ve| have| had)? (?:just |already |recently |also )?(?:(?:went|gone|travelled|traveled|been|drove|walked|flew|rode) (?:to |sa |back to )|visited |(?:stayed|stopped) (?:at|by) |did (?:go to|visit) )|(?:pumunta|nagpunta|dumaan|nakapunta|bumisita|nag-?visit) (?:na )?(?:ako|kami|tayo) (?:sa |ng )?|(?:ako|kami|tayo)(?:['’]y| ay)? (?:pumunta|nagpunta|dumaan|bumisita|nag-?visit) sa )(.+)/iu;
const unsupported =
  /\b(?:not|never|no|might|could|would|should|almost|maybe|perhaps|if|unless|usually|sometimes|always|often|every|didn['’]t|hindi|di|baka|siguro|huwag|dati|palagi|parang|sana|raw|daw)\b/iu;
const after =
  /\s+(?:yesterday|today|earlier|last|this|two weeks ago|kahapon|kanina|kagabi|nung|noong|with|together|kasama|and|at|from|for|on|para|to|before|after|again|then|lang|ulit|#)\b/iu;

export function visitedPerson(place: string) {
  return (
    !!relationQuery(place) &&
    !/^(?:kapehan|kapihan|tindahan|karinderya|bahay|opisina|restawran|kainan|botika) (?:ni|ng) \p{L}/iu.test(
      place,
    ) &&
    !/['’]s\b|\b(?:house|home|office|restaurant|cafe|shop|store)\b/iu.test(place)
  );
}

export function visits(text: string, anchor?: string) {
  const result: { place: string; evidence: string }[] = [];
  for (const clause of text.match(/[^.!?;\n]+[.!?]?/gu) ?? []) {
    const evidence = clause.trim();
    if (
      evidence.endsWith('?') ||
      unsupported.test(evidence) ||
      canceled(evidence) ||
      futureDate(evidence, anchor) ||
      retracted(text, evidence)
    )
      continue;
    const rest = evidence
      .replace(datePattern, (word, at) =>
        at === 0 || /\s/u.test(word) || /\d/u.test(word) ? ' ' : word,
      )
      .trim()
      .replace(/^,\s*/u, '')
      .replace(/\s+/gu, ' ');
    const match = completed.exec(rest);
    const place = match?.[1]
      ?.split(after)[0]
      ?.split(/[,!?.#]/)[0]
      ?.trim();
    if (
      !place ||
      /^(?:there|doon|dun|roon|somewhere|shopping|out|homework|to|for|back|sa|running|hiking|swimming)\b/i.test(
        place,
      )
    )
      continue;
    if (place.length <= 90) result.push({ place, evidence });
  }
  return result;
}

// Keep the requested destination distinct from any other words in the
// sentence. In particular “I visited Lima with Carmen” is not a visit to Carmen.
export function destination(input: string) {
  const target =
    /\b(?:(?:go|went|gone|been|travelled|traveled) (?:to|sa)|visit(?:ed)?(?: to)?|(?:pumunta|nagpunta|dumaan|bumisita|nakapunta)(?: (?:ako|kami|tayo))? sa)\s+([^?!.]+)/iu.exec(
      input,
    )?.[1];
  const place = target?.split(after)[0]?.trim();
  if (
    !place ||
    /^(?:there|doon|dun|roon|somewhere|last|today|yesterday|kahapon|kanina|kagabi|with|kasama)\b/i.test(
      place,
    )
  )
    return;
  return place;
}
