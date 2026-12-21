import type { ProviderStatus } from '../ai/mode';
import type { DownloadChoice } from '../ai/model-store';

// Until the first keyboard layout, use the regular header and field size.
export function compactComposer(viewport: number, keyboard: boolean, handsFree: boolean) {
  // A header (58), categories (102), actions (48), action hint (48), two lines
  // of text (64) and insets (26) need about 350 dp above the keyboard.
  return keyboard && !handsFree && viewport > 0 && viewport < 360;
}

// Place the menu above the draft when possible. On short screens let it
// cover the draft, keeping the action row visible and the menu scrollable.
export function modeMenuBottom(viewport: number, composer: number, gap: number, actions = 48) {
  const aboveDraft = composer + gap + 6;
  const aboveActions = actions + 8 + gap;
  const menuSpace = 4 * 48 + 14 + 6;
  return composer && viewport >= aboveDraft + menuSpace ? aboveDraft : aboveActions;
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
  actions = 48,
) {
  const normal = Math.round(Math.min(164, 120 * fontScale));
  if (!available) return normal;
  const minimum = Math.max(48, Math.ceil(22 * fontScale) + 20);
  // The measured action row, both 7 dp insets, border and gaps above and below the dock.
  const remaining = Math.floor(available - controls - cue - actions - 16 - 4 - (keyboard ? 6 : 12));
  return Math.max(minimum, Math.min(normal, remaining));
}
