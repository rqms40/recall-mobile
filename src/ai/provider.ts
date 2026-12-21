export type ModelKind = 'system' | 'downloaded';
const states = [
  'ready',
  'unsupported',
  'unsupported-language',
  'disabled',
  'needs-download',
  'downloading',
  'busy',
  'unavailable',
  'not-installed',
  'low-memory',
] as const;
export type Readiness = (typeof states)[number];
export type Failure =
  Exclude<Readiness, 'ready'> | 'refused' | 'invalid' | 'cancelled' | 'timeout' | 'truncated';
export class ModelError extends Error {
  readonly code: Failure;
  constructor(code: Failure) {
    super(code);
    this.name = 'ModelError';
    this.code = code;
  }
}
export const sentenceLimit = 8;
export type Selection = { sourceId: string; sentenceIds: readonly number[] };
type Request = {
  id: string;
  prompt: string;
  locale: string;
  maxTokens: number;
};
export type ChatMessage = { role: 'system' | 'user' | 'assistant'; content: string };
export type DialogueRequest = Request & { task: 'dialogue'; messages: ChatMessage[] };
export type Progress = { writing?: () => void; token?: (token: string) => void };
export type Generation =
  (Request & ((Selection & { task?: 'selection' }) | { task: 'reply' })) | DialogueRequest;
// The bridge for system models receives explicit, escaped role boundaries.
// Downloadable weights use the GGUF template and the corresponding tokenizer.
export function transcript(messages: ChatMessage[]) {
  return messages.map((m) => m.role + ': ' + JSON.stringify(m.content)).join('\n') + '\nassistant:';
}
export const transcriptBytes = (messages: ChatMessage[]) =>
  new TextEncoder().encode(transcript(messages)).length;
export const dialogueBudget = 1720;

export interface Provider {
  readonly kind: ModelKind;
  availability(locale: string): Promise<Readiness>;
  generate(request: Generation, progress?: Progress): Promise<string>;
  cancel(id: string): Promise<void>;
}

export interface NativeBridge {
  availability(locale: string): Promise<string>;
  generate(id: string, prompt: string, limit: number): Promise<{ status: string; text?: string }>;
  cancel(id: string): Promise<void>;
}

function readiness(value: string): Readiness {
  return states.find((s) => s === value) ?? 'unavailable';
}
function failure(code: string): Failure {
  if (code === 'cancelled' || code === 'invalid' || code === 'refused') return code;
  const state = readiness(code);
  return state === 'ready' ? 'invalid' : state;
}

function validId(value: string) {
  return typeof value === 'string' && /^[a-zA-Z0-9:_-]{1,80}$/.test(value);
}
export function bounded(request: Generation) {
  if (request.task === 'dialogue') {
    const messages = request.messages;
    if (
      !['en', 'fil-PH'].includes(request.locale) ||
      !Array.isArray(messages) ||
      messages.length < 2 ||
      messages.length > 14 ||
      messages.length % 2 !== 0 ||
      messages.some(
        (item, i) =>
          !item ||
          item.role !== (i === 0 ? 'system' : i % 2 ? 'user' : 'assistant') ||
          typeof item.content !== 'string' ||
          !item.content.trim() ||
          /<\||<\/?(?:start_of_turn|end_of_turn)>/iu.test(item.content),
      ) ||
      request.maxTokens > 192 ||
      request.prompt !== transcript(messages) ||
      transcriptBytes(messages) > dialogueBudget
    )
      throw new ModelError('invalid');
  } else if (request.task === 'reply') {
    // The prompt is assembled from public vocabulary only. Even with one
    // token per UTF-8 byte there is ample room in a 2,048-token context.
    if (
      (request.locale !== 'en' && request.locale !== 'fil-PH') ||
      typeof request.prompt !== 'string' ||
      request.prompt.length > 1150 ||
      new TextEncoder().encode(request.prompt).length > 1350 ||
      request.maxTokens > 80
    )
      throw new ModelError('invalid');
  } else if (
    (request.task !== undefined && request.task !== 'selection') ||
    !validId(request.sourceId) ||
    !Array.isArray(request.sentenceIds) ||
    !request.sentenceIds.length ||
    request.sentenceIds.length > sentenceLimit ||
    request.sentenceIds.some(
      (id, i) =>
        !Number.isInteger(id) ||
        id < 1 ||
        id > sentenceLimit ||
        request.sentenceIds.indexOf(id) !== i,
    )
  )
    throw new ModelError('invalid');
  if (
    !validId(request.id) ||
    typeof request.prompt !== 'string' ||
    !request.prompt.trim() ||
    request.prompt.length > 6000 ||
    !Number.isInteger(request.maxTokens) ||
    request.maxTokens < 1 ||
    request.maxTokens > 256
  )
    throw new ModelError('invalid');
}

export function systemProvider(native: NativeBridge | null): Provider {
  const active = new Map<string, () => void>();
  return {
    kind: 'system',
    async availability(locale) {
      if (!native) return 'unsupported';
      try {
        return readiness(await native.availability(locale));
      } catch {
        return 'unavailable';
      }
    },
    async generate(request, progress) {
      bounded(request);
      if (!native) throw new ModelError('unsupported');
      const { id, prompt, maxTokens, locale } = request;
      if (active.size) throw new ModelError('busy');
      let cancelled = false;
      let rejectCancelled: (e: ModelError) => void;
      const abort = new Promise<never>((_, reject) => {
        rejectCancelled = reject;
      });
      active.set(id, () => {
        cancelled = true;
        rejectCancelled(new ModelError('cancelled'));
      });
      try {
        const status = await Promise.race([this.availability(locale), abort]);
        if (cancelled) throw new ModelError('cancelled');
        if (status !== 'ready') throw new ModelError(status);
        progress?.writing?.();
        const reply = await Promise.race([native.generate(id, prompt, maxTokens), abort]);
        if (cancelled) throw new ModelError('cancelled');
        if (reply.status !== 'ready') throw new ModelError(failure(reply.status));
        if (typeof reply.text !== 'string' || !reply.text.trim() || reply.text.length > 4096)
          throw new ModelError('invalid');
        return reply.text;
      } catch (error) {
        // Do not put a vendor exception, note or prompt into an error message.
        throw error instanceof ModelError ? error : new ModelError('unavailable');
      } finally {
        active.delete(id);
      }
    },
    async cancel(id) {
      const abort = active.get(id);
      if (!abort) return;
      abort();
      try {
        await native?.cancel(id);
      } catch {
        /* A cancelled native request can already have exited. */
      }
    },
  };
}
export function readinessLabel(status: Readiness) {
  return {
    ready: 'Ready on this device',
    unsupported: 'Unavailable on this device',
    'unsupported-language': 'Language unavailable for this model',
    disabled: 'Enable the model in device settings',
    'needs-download': 'Model setup required in device settings',
    downloading: 'Device is preparing the model',
    busy: 'Temporarily busy',
    unavailable: 'Temporarily unavailable',
    'not-installed': 'No downloaded model',
    'low-memory': 'Insufficient memory for this model',
  }[status];
}
export function localLanguage(input: string, fallback = 'en') {
  return /\b(?:nasaan|nasan|saan|ano|anong|ang|mga|aking|kailan|sino|yung|ng|ko|naman|paki|kamusta|kumusta)\b/i.test(
    input,
  )
    ? 'fil-PH'
    : fallback;
}
