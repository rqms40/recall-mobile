import { actionFor, type Composer } from '../domain/composer.ts';
import type { Library } from '../domain/memory.ts';
import { playback } from './output.ts';

// A transcript never answers a confirmation. Even the ordinary Auto path
// must show an explicit review before saving voice input.
export function spokenAction(control: Composer, draft: string, proposal: boolean) {
  if (proposal) return 'blocked';
  const { kind } = actionFor(control, draft);
  return kind === 'save' || kind === 'review' ? 'confirm' : 'send';
}

export function autoplayTarget(library: Library, chat: string, id: string, pending?: string) {
  const turn = library.turns.findLast((t) => t.chat === chat);
  if (turn?.id !== id) return;
  if (pending === id) return 'wait';
  if (!pending) return playback(library, turn);
}

// Android pauses its Activity under the permission dialog. No microphone is
// open at this point. A grant still has to pass the JS and native foreground
// checks before capture can start. iOS prompts normally report "inactive".
export function leaveVoice(phase: string, next: string, platform: string) {
  if (next === 'active') return false;
  if (phase !== 'permission') return true;
  return next === 'background' && platform !== 'android';
}
