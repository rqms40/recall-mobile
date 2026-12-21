import { identity } from '../domain/facts.ts';
import type { Memory } from '../domain/memory.ts';
import { evidenceStatements, instruction, likes, overview } from './support.ts';

// Polarity is a veto only. Neither a dislike nor the absence of a dislike
// proves a positive preference. Match the whole person and object.
const english =
  /^([\p{L}'’-]+) (likes?|loves?|prefers?|dislikes?|hates?|(?:do|does)(?: not|n['’]t) like|no longer likes?) (.+)$/iu;
const filipino =
  /^(gusto|mahilig|ayaw|hindi (?:na )?gusto) (?:ni |si )?([\p{L}'’-]+) (?:ang|sa) (.+)$/iu;
function stances(note: Memory, question: string) {
  return evidenceStatements(note, question).flatMap((s) => {
    if (instruction(s)) return [];
    const text = s.replace(/[.!]$/u, '');
    const en = english.exec(text);
    const tl = en ? null : filipino.exec(text);
    const person = en?.[1] ?? tl?.[2];
    const verb = en?.[2] ?? tl?.[1];
    const value = en?.[3] ?? tl?.[3];
    if (!person || !verb || !value || /^(?:he|she|they|siya)$/iu.test(person)) return [];
    const negative = /^(?:dislike|hate|do|no longer|ayaw|hindi)/iu.test(verb);
    const owner = /^(?:ko|ako)$/iu.test(person) ? 'i' : identity(person);
    return [{ key: owner + ':' + identity(value), negative }];
  });
}

// Add the opposing source to the saved answer even if rank or polarity
// would exclude it. At restore time both revisions must still be present.
export function preferenceConflict(question: string, notes: Memory[], pool = notes) {
  if (
    !notes.length ||
    !(likes.test(question) || /\bdislikes?\b/iu.test(question) || overview.test(question))
  )
    return;
  const known = notes.flatMap((n) => stances(n, question));
  if (!known.length) return;
  const hasNegative = known.some((s) => s.negative);
  for (const other of pool) {
    if (
      other.sample ||
      (!hasNegative &&
        !/\b(?:dislikes?|hates?|does|do|doesn|don|no longer|ayaw|hindi)\b/iu.test(other.text))
    )
      continue;
    if (!/\b(?:likes?|loves?|prefers?|dislikes?|hates?|gusto|mahilig|ayaw)\b/iu.test(other.text))
      continue;
    for (const next of stances(other, question))
      if (known.some((s) => s.key === next.key && s.negative !== next.negative)) return other;
  }
}
