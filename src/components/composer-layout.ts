import type { ProviderStatus } from '../ai/mode';
import type { DownloadChoice } from '../ai/model-store';

// Until the first keyboard layout, use the regular header and field size.
export function compactComposer(viewport: number, keyboard: boolean, handsFree: boolean) {
  // A header (58), wrapped controls (164), action hint (48), two lines
  // of text (64) and insets (26) need 360 dp above the keyboard.
  return keyboard && !handsFree && viewport > 0 && viewport < 360;
}

export function modeLayout(width: number, fontScale: number, compact: boolean) {
  if (width / fontScale >= 264) return 'regular';
  // Reserve 32 dp of side padding, 8 for the bar and 9 for the gaps.
  // Give the longer Cancel and AI Chat labels a larger share on short screens.
  if (compact && width >= 320 && (width - 49) / fontScale >= 204) return 'fitted';
  return 'wrapped';
}

export function inlineReadiness(body: number, fontScale: number, keyboard: boolean) {
  return keyboard && body > 0 && (body < 296 || (body < 360 && fontScale > 1.2));
}

// Details remain in the accessibility label and the setup screen.
export function compactStatus(
  { provider, mode, status, checkingFile }: ProviderStatus,
  choice?: DownloadChoice,
) {
  const local = choice === 'multilingual' ? 'Gemma 4 E2B' : 'Qwen 0.5B';
  if (provider) return (provider.kind === 'system' ? 'System AI' : local) + '\nReady';
  if (mode === 'search') return 'Search only\nAI off';
  const name = mode === 'system' ? 'System AI' : mode === 'auto' ? 'Automatic' : local;
  const state =
    checkingFile || !status
      ? 'Checking…'
      : {
          ready: 'Ready',
          unsupported: 'Unavailable',
          'unsupported-language': 'Unavailable',
          disabled: 'Disabled',
          'needs-download': 'Setup needed',
          downloading: 'Preparing…',
          busy: 'Busy',
          unavailable: 'Unavailable',
          'not-installed': 'Not installed',
          'low-memory': 'Low memory',
        }[status];
  return name + '\n' + state;
}

export function draftHeight(
  available: number,
  controls: number,
  cue: number,
  fontScale: number,
  keyboard: boolean,
) {
  const normal = Math.round(Math.min(164, 120 * fontScale));
  if (!available) return normal;
  const minimum = Math.max(48, Math.ceil(22 * fontScale) + 20);
  // Both 7 dp insets, glass border and the space above and below the dock.
  const remaining = Math.floor(available - controls - cue - 16 - 4 - (keyboard ? 6 : 12));
  return Math.max(minimum, Math.min(normal, remaining));
}
