import { replyText, dialogueStatus } from './dialogue.ts';
import { socialReply, usesFilipino } from '../domain/intent.ts';
import type { Turn, Memory } from '../domain/memory.ts';
import { renderReply } from './generation.ts';
import { excerpt } from './rag.ts';
import { response, type Response } from './answers.ts';
import { period } from './resolve.ts';

const methods = {
  dialogue: 'Chat only',
  search: 'Search only',
  semantic: 'Semantic search',
  keyword: 'Keyword search',
  social: 'Chat only',
  updated: 'Memory updated',
  target: 'No changes',
  clarify: 'Chat only',
  ambiguous: 'No changes',
  context: 'Previous source',
  relationship: 'Relationship search',
  calendar: 'Date search',
  recap: 'Local recap',
  filtered: 'Filtered memories',
  edited: 'Ask again to refresh the result',
};
function heading(turn: Turn, result: Response) {
  if (result.status === 'stale' && !turn.revisions && turn.method !== 'edited' && turn.source)
    return usesFilipino(turn.question ?? '')
      ? 'Dating paghahanap. Magtanong ulit para sa bagong sagot.'
      : 'Earlier search. Ask again for a current answer.';
  if (result.status === 'stale') return 'Source updated';
  if (!turn.question) return 'I’ve saved that for you.';
  if (result.status === 'sample') return 'Here’s an example from the sample library.';
  if (result.status === 'ambiguous') return 'Which of these did you mean?';
  if (turn.source) return 'I can’t confirm that detail from the original.';
  return usesFilipino(turn.question)
    ? 'Wala akong nakitang tugma sa mga tala mo. Subukan ang pangalan o ibang detalye.'
    : 'I couldn’t find that in your memories. Try a name or another detail.';
}
export function present(turn: Turn, notes: Memory[], history: Turn[] = []) {
  const dialogue = turn.method === 'dialogue';
  const chat = dialogue ? replyText(turn, history) : chatReply(turn, notes);
  const result: Response =
    dialogue || chat ? { status: 'chat', claims: [], reply: chat } : response(turn, notes, history);
  const quote =
    turn.method === 'edited' || !['sample', 'answer'].includes(result.status)
      ? undefined
      : excerpt(
          turn,
          notes.find((n) => n.id === turn.answer?.sourceId),
        );
  const generated = turn.wording
    ? renderReply({ turn, notes }, history, turn.wording, result)
    : undefined;
  const recorded = turn.dialogue;
  const reportProvider =
    recorded?.state === 'complete' && chat
      ? recorded.provider
      : generated
        ? turn.wording?.provider
        : quote
          ? turn.answer?.provider
          : undefined;
  const label = reportProvider
    ? (reportProvider === 'system' ? 'System AI' : 'Downloaded AI') +
      (recorded?.state === 'complete' && recorded.omitted ? ' · Recent turns only' : '')
    : recorded?.state === 'quote'
      ? 'From this chat'
      : methods[turn.method ?? 'keyword'];
  const when = period(turn.question ?? '');
  const reply = generated ?? result.reply;
  const note = notes[0];
  const scope =
    turn.method !== 'edited' &&
    note &&
    when &&
    !reply &&
    (when === 'latest'
      ? 'Latest at the time'
      : when === 'previous'
        ? 'Previous entry'
        : new Date(note.date).toLocaleDateString(undefined, {
            month: 'short',
            day: 'numeric',
            year: 'numeric',
          }));
  return {
    ...result,
    reply,
    quote,
    reportProvider,
    heading: dialogue ? (chat ?? dialogueStatus(turn)) : heading(turn, result),
    excerptOnly: !!quote && !generated,
    label: scope ? scope + ' · ' + label : label,
  };
}

function chatReply(turn: Turn, notes: Memory[]) {
  if (turn.method === 'search') return 'Search stopped.';
  const q = turn.question ?? '';
  const tl = usesFilipino(q);
  switch (turn.method) {
    case 'social':
      return socialReply(q) ?? 'I’m listening.';
    case 'target':
      return tl
        ? 'Aling tala ang ibig mong sabihin? Wala pa akong binago.'
        : 'Which memory did you mean? Give me a name or detail. I haven’t changed anything.';
    case 'ambiguous':
      return 'Which date did you mean? I haven’t changed the memory.';
    case 'clarify':
      return tl
        ? 'Gusto mo bang itala o hanapin ko ito? Sabihin ang “Tandaan mo” para itala ito.'
        : 'Should I save that or look for it? Say “Remember” to save it, or ask a question.';
    case 'updated':
      return notes.length ? 'I’ve updated that memory.' : undefined;
  }
}
