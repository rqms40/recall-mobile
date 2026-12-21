import { actionLabel, message } from './intent.ts';

export type ComposeMode = 'auto' | 'ask' | 'ai';
export type Control = ComposeMode | 'save';
export type Composer = { mode: ComposeMode; saving: boolean; access: boolean };

// Only the base mode is a preference. A save and permission to consult
// memories are temporary and never survive reopening or changing chats.
export const beginComposer = (mode: ComposeMode = 'auto'): Composer => ({
  mode,
  saving: false,
  access: false,
});
export function switchMode(current: Composer, choice: Control): Composer {
  if (choice === 'save') return { ...current, saving: !current.saving };
  if (choice === current.mode) return { ...current, saving: false };
  return beginComposer(choice);
}

// A description of the next press, free of search, storage and model calls.
// Only Auto is allowed to run the existing intent/continuation machinery.
export function actionFor(current: Composer, draft: string) {
  const text = draft.trim();
  if (current.saving) return { kind: 'save', text, label: 'Save memory' } as const;
  if (current.mode === 'ask') return { kind: 'ask', text, label: 'Search memories' } as const;
  const detected = message(text);
  if (current.mode === 'ai') {
    if (detected.explicit && detected.kind === 'save')
      return { kind: 'review', text: detected.text, label: 'Review save' } as const;
    return { kind: 'dialogue', text, label: 'Send to AI Chat' } as const;
  }
  return { kind: detected.kind, text, label: actionLabel(detected.kind) } as const;
}
