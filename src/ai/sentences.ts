import type { Memory } from '../domain/memory.ts';
import { readDate } from '../domain/temporal.ts';
import { datedClause } from './support.ts';
import { dateLabel } from './temporal.ts';

// Change only the grammatical subject in simple first-person statements. For
// other wording use the speaker's exact sentence, with its original perspective.
export function say(original: string) {
  const sentence = original.trim();
  if (!sentence) return '';
  const end = /[.!?]$/u.test(sentence) ? '' : '.';
  if (
    /^The [\p{L}\p{M} '-]+ (?:is|are) mine[.!]?$/iu.test(sentence) &&
    !/\b(?:your|my|our|you|i|we|me|us)\b/iu.test(sentence)
  )
    return sentence.replace(/\bmine(?=[.!]?$)/iu, 'yours') + end;
  if (
    /\b(?:my|our|i|we|me|us|mine|ours|yours|your|you)\b/iu.test(
      sentence.slice(sentence.indexOf(' ') + 1),
    )
  )
    return '“' + sentence + '”';
  if (/^I am /iu.test(sentence)) return sentence.replace(/^I am /iu, 'You are ') + end;
  if (/^I was /iu.test(sentence)) return sentence.replace(/^I was /iu, 'You were ') + end;
  if (/^I /u.test(sentence)) return sentence.replace(/^I /u, 'You ') + end;
  if (/^My /iu.test(sentence)) return sentence.replace(/^My /iu, 'Your ') + end;
  if (
    /^(?:The |\p{Lu}[\p{L}'’-]+ (?:likes|dislikes|loves|prefers|wants|is)|\p{Lu}[\p{L}]+['’]s )/u.test(
      sentence,
    )
  )
    return sentence + end;
  return '“' + sentence + '”';
}

export function eventBody(note: Memory, s: string) {
  const event = note.event;
  if (!event || !datedClause(note, s)) return;
  if (event.basis === 'manual' && readDate(s, note.created?.day).kind !== 'none') return;
  return event.phrase
    ? s
        .replace(event.phrase, '')
        .trim()
        .replace(/^,\s*/u, '')
        .replace(/\s+([.!?,;])/gu, '$1')
        .replace(/\s+/gu, ' ')
    : s;
}

export function eventSentence(body: string, original: string) {
  const paraphrase = say(body);
  return paraphrase.startsWith('“') ? '“' + original + '”' : paraphrase;
}

export function eventText(note: Memory, s: string) {
  const event = note.event;
  if (!event || !datedClause(note, s)) return say(s);
  const body = eventBody(note, s);
  if (!body) return;
  return dateLabel(event, false) + ' · ' + eventSentence(body, s);
}
