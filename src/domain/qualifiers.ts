import { absoluteDate, datePattern } from './datePatterns.ts';
// A subsequent correction can withdraw a syntactically complete assertion.
// Look only at an immediate continuation. Cancelling an unrelated class later
// in a note does not retract a visit.
const withdrawal =
  /^(?:(?:actually|sorry|no|wait)[, ]+)?(?:correction\b|i (?:never went|did not go|didn['’]t go)(?! to\b)|i was (?:wrong|mistaken|(?:only |just )?(?:kidding|joking))\b|(?:that|this|it)(?: (?:visit|trip|event|detail|part))? (?:is|was|got|has been) (?:a mistake|wrong|stolen|lost|not (?:there|true|mine|ours|correct)|no longer (?:there|correct|true)|cancelled|canceled|called off|postponed)|(?:they|those) (?:are|were) (?:not (?:mine|ours)|no longer there)|(?:it|that|this|the number) (?:has )?changed to\b|(?:mali pala|hindi (?:pala )?(?:sa akin|natuloy|totoo)))\b/iu;

export function retracted(text: string, clause: string) {
  if (!clause) return false;
  // Identical assertions have no distinct source offsets after restoration.
  // An explicit withdrawal of any occurrence invalidates the shared text.
  for (let i = text.indexOf(clause); i >= 0; i = text.indexOf(clause, i + clause.length)) {
    const next = text
      .slice(i + clause.length)
      .trimStart()
      .replace(/^;\s*/u, '');
    if (!next) continue;
    if (
      withdrawal.test(next) ||
      /^actually[, ]+(?:(?:she|he|they) (?:is|are) (?:my|our) \p{L}+|(?:i|we) (?:went|visited|stayed|drove|never|did))\b/iu.test(
        next,
      ) ||
      /^(?:actually[, ]+)?(?:(?:my|the|our|that) (?:trip|meeting|visit|plan|outing) (?:(?:did not|didn['’]t) happen|(?:was|got|is|has been) (?:cancell?ed|postponed|called off))|(?:i|we|they) (?:called (?:it|that) off|cancell?ed (?:it|that)))\b/iu.test(
        next,
      ) ||
      /^(?:that|it) was (?:my |the |our )?plan\b/iu.test(next) ||
      /^(?:but )?now (?:it(?:['’]s| is)|they(?:['’]re| are))\b/iu.test(next)
    )
      return true;
    const denied = /^i (?:never went|did not go|didn['’]t go) to ([^.!?;,\n]+)/iu.exec(next)?.[1];
    if (denied && clause.toLowerCase().includes(denied.toLowerCase().trim())) return true;
  }
  return false;
}

export function canceled(text: string) {
  return /\b(?:(?:(?:the |my |our |that )?(?:trip|outing|event|visit|meeting|plan)|it) (?:was|got|is|has been) (?:cancell?ed|postponed|called off)|hindi (?:pala )?natuloy|(?:but|except) (?:i |we )?(?:cancell?ed|called (?:it|that) off)|tomorrow|bukas|next (?:\w+day|week|weekend|month|year))\b/iu.test(
    text,
  );
}

// Explicit future dates never turn into completed undated events merely
// because the question omitted a time. Use the original statement's day.
export function futureDate(text: string, anchor?: string) {
  if (!anchor || !/\b[1-9][0-9]{3}\b/u.test(text)) return false;
  for (const match of text.matchAll(datePattern)) {
    const event = absoluteDate(
      match[0].toLowerCase().replace(/^(?:around|about|roughly|approximately|bandang|mga) /u, ''),
      anchor,
    );
    if (event && event.start > anchor) return true;
  }
  return false;
}
