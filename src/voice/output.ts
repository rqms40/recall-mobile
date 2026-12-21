import { dialogueStyle } from '../ai/dialogue.ts';
import { plainText } from '../ai/format-chat.ts';
import { present } from '../ai/presentation.ts';
import { sourceIds, type Library, type Memory, type Turn } from '../domain/memory.ts';
import { voiceId, type Language, type SpeechLanguage } from './preferences.ts';
export { voiceDefaults } from './preferences.ts';

export type InstalledVoice = {
  id: string;
  label: string;
  language: string;
  offline: boolean;
  quality?: number;
  preferred?: boolean;
};
export function languageFor(text: string, choice: Language = 'auto'): SpeechLanguage {
  if (choice === 'english') return 'en';
  if (choice !== 'auto') return 'fil';
  return dialogueStyle(text) === 'English' &&
    !/\b(?:mo|iyong|kang|baka|rin|sa|si|mga|puwede|ano|dahil|pagkatapos|pumunta|bumili|parang|ngayon|kahapon|subukan|sana|maaaring|gusto|kayo|kumusta|kamusta)\b/iu.test(
      text,
    )
    ? 'en'
    : 'fil';
}
export function inputLanguage(choice: Language, device: string) {
  if (
    choice === 'mixed' ||
    choice === 'filipino' ||
    (choice === 'auto' && /^(?:fil|tl)(?:[-_]|$)/i.test(device))
  )
    return 'fil-PH';
  return /^en[-_][a-z]{2}$/i.test(device) ? device.replace('_', '-') : 'en-US';
}
export function availableVoices(voices: InstalledVoice[], language: SpeechLanguage) {
  const pattern = language === 'fil' ? /^(?:fil|tl)(?:[-_]|$)/iu : /^en(?:[-_]|$)/iu;
  return voices.filter(
    (v) =>
      v.offline === true &&
      voiceId(v.id) &&
      pattern.test(v.language) &&
      typeof v.label === 'string',
  );
}
export function chooseVoice(
  voices: InstalledVoice[],
  language: SpeechLanguage,
  id?: string,
  locale = 'en-US',
) {
  const matches = availableVoices(voices, language);
  if (id) return matches.find((v) => v.id === id);
  const preferred = language === 'fil' ? 'fil-ph' : inputLanguage('english', locale).toLowerCase();
  // Android can list a generic language alias alongside several installed
  // voices. Keep the requested accent, then rank by engine quality and default.
  const rank = (v: InstalledVoice) => {
    const localeMatch = v.language.replace('_', '-').toLowerCase() === preferred;
    const quality = Math.min(500, Math.max(0, v.quality ?? 0));
    return (
      Number(localeMatch) * 10000 +
      quality * 4 +
      Number(!/-language$/i.test(v.id)) * 2 +
      Number(!!v.preferred)
    );
  };
  return matches.sort((a, b) => rank(b) - rank(a))[0];
}
export function appendTranscript(draft: string, result: string) {
  const add = result.trim();
  if (!add) return;
  const text = draft + (draft && !/\s$/u.test(draft) ? ' ' : '') + add;
  if (text.length <= 1500) return text;
}

export type Playback = { turn: Turn; sources: Memory[]; text: string };
// At the point of playback derive only the current, validated presentation.
// Never fall back to the stored model text, a stale excerpt or a partial token.
export function playback(library: Library, turn: Turn): Playback | undefined {
  if (
    !turn.question ||
    turn.method === 'search' ||
    turn.method === 'edited' ||
    !library.turns.includes(turn)
  )
    return;
  const originalIds = sourceIds(turn);
  const ids = new Set(originalIds);
  const sources = library.memories.filter((m) => ids.has(m.id));
  if (sources.length !== ids.size) return;
  const view = present(turn, sources, library.turns);
  if (view.status === 'stale' || (turn.dialogue && !view.reply)) return;
  const text =
    turn.dialogue?.state === 'complete'
      ? plainText(view.reply!)
      : view.status === 'sample'
        ? 'Sample memory. ' + sources.map((x) => x.text).join(' ')
        : (view.reply ?? view.heading);
  if (!text.trim()) return;
  return { turn, sources, text };
}
export function stillPlayable(library: Library, item: Playback, chat: string) {
  if (item.turn.chat !== chat) return false;
  const current = playback(library, item.turn);
  return (
    !!current &&
    current.text === item.text &&
    item.sources.length === current.sources.length &&
    item.sources.every((source) => current.sources.includes(source))
  );
}
