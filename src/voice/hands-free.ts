import type { Playback } from './output.ts';
import type { VoicePreferences } from './preferences.ts';
import type { VoiceSession } from './session.ts';

export const reviewTime = 5000;
export const echoDelay = 850;
type Step =
  | { phase: 'off' | 'input' | 'editing' | 'hold' | 'speaking' }
  | { phase: 'review'; text: string; deadline: number }
  | { phase: 'thinking'; id: string }
  | { phase: 'quiet'; deadline: number };

// The microphone only starts on explicit entry or after a native playback
// completion followed by a quiet interval. No recognition event can write.
// Timer callbacks must still own the exact step that scheduled them.
export class HandsFree {
  private step: Step = { phase: 'off' };
  private session: VoiceSession;
  private locale = 'en-US';
  private listeners = new Set<() => void>();
  private now: () => number;
  constructor(session: VoiceSession, now = () => performance.now()) {
    this.session = session;
    this.now = now;
  }
  snapshot = () => this.step;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  private set(step: Step) {
    this.step = step;
    for (const listener of this.listeners) listener();
  }
  connect = () => {
    const remove = this.session.subscribe(() => {
      if (this.step.phase === 'off') return;
      const state = this.session.snapshot();
      if (state.phase === 'error') this.set({ phase: 'off' });
      else if (state.phase === 'review' && state.text && this.step.phase === 'input')
        this.set(
          state.tentative
            ? { phase: 'editing' }
            : { phase: 'review', text: state.text, deadline: this.now() + reviewTime },
        );
      else if (state.phase === 'done' && this.step.phase === 'speaking')
        this.set({ phase: 'quiet', deadline: this.now() + echoDelay });
    });
    return () => {
      remove();
      this.exit();
    };
  };
  private listen() {
    this.set({ phase: 'input' });
    void this.session.listen(this.locale);
  }
  start(locale: string, draft = '') {
    if (draft.trim() || !['off', 'hold', 'editing'].includes(this.step.phase)) return;
    this.locale = locale;
    this.listen();
  }
  due(step: Step, text: string) {
    return (
      this.step === step &&
      step.phase === 'review' &&
      step.text === text &&
      this.now() >= step.deadline
    );
  }
  edit = () => {
    if (this.step.phase === 'review') this.set({ phase: 'editing' });
  };
  reviewing() {
    return this.step.phase === 'review' || this.step.phase === 'editing';
  }
  // The composer or its menu has the user's attention. Revoke the exact
  // countdown but keep transcript review in force even after a replacement.
  pauseForInput() {
    if (this.reviewing()) this.edit();
    else this.hold();
  }
  hold = () => {
    if (this.step.phase !== 'off') this.set({ phase: 'hold' });
    this.session.stop();
  };
  exit = () => {
    if (this.step.phase !== 'off') this.set({ phase: 'off' });
    this.session.stop();
  };
  waitFor(id: string) {
    if (this.step.phase === 'hold') this.set({ phase: 'thinking', id });
  }
  play(target: Playback, prefs: VoicePreferences, locale: string) {
    if (this.step.phase !== 'thinking' || this.step.id !== target.turn.id) return false;
    this.set({ phase: 'speaking' });
    void this.session.play(target, prefs, locale);
    return true;
  }
  next(step: Step) {
    if (
      this.step !== step ||
      step.phase !== 'quiet' ||
      this.now() < step.deadline ||
      this.session.snapshot().phase !== 'done'
    )
      return false;
    this.listen();
    return true;
  }
}
