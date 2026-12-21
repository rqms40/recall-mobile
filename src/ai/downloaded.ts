import {
  bounded,
  ModelError,
  type Generation,
  type Provider,
  type Progress,
  type Readiness,
} from './provider.ts';
import type { ModelStore } from './model-store.ts';

// The decoder can return plausible, incomplete text at the token limit.
// Preserve the interrupted row for Retry without approving an unfinished reply.
export function completedText(result: { text: string; stopped_limit: number | boolean }) {
  if (result.stopped_limit) throw new ModelError('truncated');
  return result.text;
}

export interface Inference {
  answer(request: Generation, progress?: Progress): Promise<string>;
  cancel(): Promise<void>;
  release(): Promise<void>;
}
export function downloadedProvider(
  store: ModelStore,
  capacity: () => Readiness,
  load: (path: string) => Promise<Inference>,
): Provider & { release: () => Promise<void> } {
  type Active = { id: string; cancelled: boolean; model?: Inference; done: Promise<void> };
  let active: Active | undefined;
  const cancel = async (id: string) => {
    if (!active || active.id !== id) return;
    active.cancelled = true;
    await active.model?.cancel().catch(() => {});
  };
  const availability = async (): Promise<Readiness> => {
    if (active) return 'busy';
    const status = store.snapshot().state;
    if (status === 'downloading' || status === 'verifying' || status === 'cancelling')
      return 'downloading';
    if (status === 'removing') return 'busy';
    try {
      await store.check();
      return store.path() ? capacity() : 'not-installed';
    } catch {
      return 'unavailable';
    }
  };
  return {
    kind: 'downloaded',
    availability,
    async generate(request: Generation, progress?: Progress) {
      bounded(request);
      if (active) throw new ModelError('busy');
      const path = store.path();
      if (!path) throw new ModelError('not-installed');
      const status = capacity();
      if (status !== 'ready') throw new ModelError(status);
      let finish: () => void;
      const job: Active = {
        id: request.id,
        cancelled: false,
        done: new Promise<void>((resolve) => {
          finish = resolve;
        }),
      };
      active = job;
      try {
        job.model = await load(path);
        if (job.cancelled) throw new ModelError('cancelled');
        progress?.writing?.();
        const raw = await job.model.answer(request, progress);
        if (job.cancelled) throw new ModelError('cancelled');
        if (!raw || raw.length > 4096) throw new ModelError('invalid');
        return raw;
      } catch (error) {
        if (job.cancelled) throw new ModelError('cancelled');
        throw error instanceof ModelError ? error : new ModelError('unavailable');
      } finally {
        // Free the context and its KV cache after every answer, even on cancellation.
        await job.model?.release().catch(() => {});
        active = undefined;
        finish!();
      }
    },
    cancel,
    async release() {
      const job = active;
      if (job) {
        await cancel(job.id);
        await job.done;
      }
    },
  };
}
