import { chooseVoice, languageFor, type InstalledVoice, type Playback } from './output.ts';
import type { VoicePreferences, SpeechLanguage } from './preferences.ts';

export const voiceFailures = {
  'no-voice':
    'An installed offline voice is missing. Choose a voice or language in Voice settings.',
  'no-recognizer': 'On-device dictation isn’t available here. You can still type.',
  'no-language':
    'This dictation language isn’t installed for offline use. Choose another language in Voice settings or type.',
  denied: 'Microphone or speech access is off. You can type or change access in device settings.',
  interrupted: 'Audio was interrupted. Start again when you’re ready.',
  empty: 'I didn’t catch that. Try dictating again or type.',
  busy: 'Audio is in use. Try again in a moment.',
  unavailable: 'Offline audio couldn’t start. Try again or use the keyboard.',
  lengthy: 'This transcript won’t fit. Shorten the draft and dictate a smaller part.',
} as const;
export type VoiceFailure = keyof typeof voiceFailures;
type Start = 'ready' | VoiceFailure;
export type VoiceEvent = {
  id: string;
  type:
    | 'speaking'
    | 'word'
    | 'done'
    | 'listening'
    | 'partial'
    | 'segment'
    | 'finishing'
    | 'transcript'
    | 'error'
    | 'interrupted';
  text?: string;
  reason?: VoiceFailure;
};
export type VoiceBridge = {
  voices(): Promise<InstalledVoice[]>;
  supported(locale: string): Promise<Start>;
  permission(): Promise<Start>;
  listen(id: string, locale: string): Promise<Start>;
  finish(id: string): Promise<boolean>;
  speak(id: string, text: string, voice: string, rate: number): Promise<Start>;
  pause(id: string): Promise<boolean>;
  resume(id: string): Promise<boolean>;
  stop(id: string): void;
  addListener(
    event: 'voice',
    listener: (event: VoiceEvent | { type: 'route' }) => void,
  ): {
    remove(): void;
  };
};

type Phase =
  | 'idle'
  | 'checking'
  | 'permission'
  | 'starting'
  | 'listening'
  | 'finishing'
  | 'review'
  | 'preparing'
  | 'speaking'
  | 'paused'
  | 'done'
  | 'error';
export type VoiceState = {
  phase: Phase;
  id?: string;
  target?: Playback;
  text?: string;
  reason?: VoiceFailure;
  word?: number;
  tentative?: boolean;
  segments?: string;
};
let sequence = 0;
const activeInput = ['starting', 'listening', 'finishing'];
const activeSpeech = ['preparing', 'speaking', 'paused'];
export class VoiceSession {
  private state: VoiceState = { phase: 'idle' };
  private listeners = new Set<() => void>();
  private bridge: VoiceBridge | null;
  private started?: string;
  private timer?: ReturnType<typeof setTimeout>;
  constructor(bridge: VoiceBridge | null) {
    this.bridge = bridge;
  }
  subscribe = (f: () => void) => {
    this.listeners.add(f);
    return () => {
      this.listeners.delete(f);
    };
  };
  snapshot = () => this.state;
  connect = (cancelWaiting?: () => boolean) => {
    const subscription = this.bridge?.addListener('voice', (event) => {
      if (event.type !== 'route') return this.receive(event);
      // Between recognition and playback there may be no current native
      // request. Invalidate that continuation before notifying the UI.
      const waiting = cancelWaiting?.();
      if (!this.state.id && !waiting) return;
      this.stop();
      this.update({ phase: 'error', reason: 'interrupted' });
    });
    return () => {
      subscription?.remove();
      this.stop();
    };
  };
  private update(next: VoiceState) {
    this.state = next;
    for (const f of this.listeners) f();
  }
  private matches(id: string) {
    return this.state.id === id;
  }
  private deadline(id: string, ms: number) {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.fail(id, 'interrupted'), ms);
  }
  private fail(id: string, reason: VoiceFailure) {
    if (!this.matches(id)) return;
    this.stop();
    this.update({
      phase: 'error',
      reason: Object.hasOwn(voiceFailures, reason) ? reason : 'unavailable',
    });
  }
  stop = () => {
    const id = this.state.id;
    clearTimeout(this.timer);
    if (this.state.phase !== 'idle') this.update({ phase: 'idle' });
    if (id && this.started === id) this.bridge?.stop(id);
    this.started = undefined;
  };
  private receive = (e: VoiceEvent) => {
    if (!this.matches(e.id)) return;
    const old = this.state;
    if (e.type === 'error' || e.type === 'interrupted') {
      this.fail(e.id, e.type === 'error' ? (e.reason ?? 'unavailable') : 'interrupted');
    } else if (activeInput.includes(old.phase)) {
      if (e.type === 'listening' && old.phase === 'starting')
        this.update({ ...old, phase: 'listening' });
      if ((e.type === 'partial' || e.type === 'segment') && e.text?.trim()) {
        const text = [old.segments, e.text.trim()].filter(Boolean).join(' ');
        if (text.length > 1500) return this.fail(e.id, 'lengthy');
        this.update({ ...old, text, segments: e.type === 'segment' ? text : old.segments });
      }
      if (e.type === 'finishing') {
        this.deadline(e.id, 7500);
        this.update({ ...old, phase: 'finishing' });
      }
      if (e.type === 'transcript') {
        clearTimeout(this.timer);
        const final = e.text?.trim();
        const text = final || old.text?.trim();
        if (!text || text.length > 1500) return this.fail(e.id, text ? 'lengthy' : 'empty');
        // Some Android recognizers return an empty results bundle after
        // live hypotheses. Preserve that draft for explicit review only.
        this.update({ phase: 'review', text, tentative: !final && old.segments !== text });
      }
    } else if (activeSpeech.includes(old.phase)) {
      if (e.type === 'speaking' && old.phase !== 'paused') {
        this.deadline(e.id, Math.max(60000, (old.target?.text.length ?? 0) * 270));
        this.update({ ...old, phase: 'speaking' });
      }
      if (e.type === 'word' && old.phase === 'speaking')
        this.update({ ...old, word: (old.word ?? 0) + 1 });
      if (e.type === 'done' && old.phase !== 'paused') {
        clearTimeout(this.timer);
        this.update({ phase: 'done', target: old.target });
      }
    }
  };
  play(target: Playback, prefs: VoicePreferences, device = 'en-US') {
    const language = languageFor(target.text, prefs.language);
    return this.speak(target.text, language, prefs[language], prefs.rate, device, target);
  }
  preview(language: SpeechLanguage, voice: string, rate: VoicePreferences['rate']) {
    const sample =
      language === 'en'
        ? 'Hi, this is Recall. Your keys are in the blue bowl by the door.'
        : 'Kumusta! Nasa asul na mangkok sa tabi ng pinto ang mga susi mo.';
    return this.speak(sample, language, voice, rate, '');
  }
  private async speak(
    text: string,
    language: SpeechLanguage,
    voice: string | undefined,
    rate: number,
    device: string,
    target?: Playback,
  ) {
    this.stop();
    const id = 'speech-' + ++sequence;
    this.update({ id, phase: 'preparing', target });
    this.deadline(id, 18000);
    if (!this.bridge) return this.fail(id, 'no-voice');
    try {
      const voices = await this.bridge.voices();
      if (!this.matches(id)) return;
      const selected = chooseVoice(voices, language, voice, device);
      if (!selected) return this.fail(id, 'no-voice');
      this.started = id;
      const status = await this.bridge.speak(id, text, selected.id, rate);
      if (status !== 'ready') this.fail(id, status);
    } catch {
      this.fail(id, 'unavailable');
    }
  }
  async listen(locale: string) {
    this.stop();
    const id = 'input-' + ++sequence;
    this.update({ id, phase: 'checking' });
    this.deadline(id, 15000);
    if (!this.bridge) return this.fail(id, 'no-recognizer');
    try {
      const available = await this.bridge.supported(locale);
      if (!this.matches(id)) return;
      if (available !== 'ready') return this.fail(id, available);
      clearTimeout(this.timer);
      this.update({ id, phase: 'permission' });
      const permission = await this.bridge.permission();
      if (!this.matches(id)) return;
      if (permission !== 'ready') return this.fail(id, permission);
      this.update({ id, phase: 'starting' });
      this.deadline(id, 45000);
      this.started = id;
      const result = await this.bridge.listen(id, locale);
      if (result !== 'ready') this.fail(id, result);
    } catch {
      this.fail(id, 'unavailable');
    }
  }
  private async command(action: 'pause' | 'resume' | 'finish', from: Phase, to: Phase) {
    const { id, phase } = this.state;
    if (!id || !this.bridge || phase !== from) return;
    if (to === 'finishing') this.deadline(id, 7500);
    else if (to === 'paused') clearTimeout(this.timer);
    else this.deadline(id, 18000);
    this.update({ ...this.state, phase: to });
    try {
      const ok = await this.bridge[action](id);
      if (!ok) this.fail(id, 'interrupted');
    } catch {
      this.fail(id, 'interrupted');
    }
  }
  pause = () => this.command('pause', 'speaking', 'paused');
  resume = () => this.command('resume', 'paused', 'preparing');
  finish = () => this.command('finish', 'listening', 'finishing');
}
