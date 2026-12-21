// Only the immutable public model URL is passed to the download adapter.
// Changing the weights requires changing all three pins and the license notice.
export const modelSpec = {
  name: 'Qwen2.5 0.5B Instruct',
  url: 'https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF/resolve/9217f5db79a29953eb74d5343926648285ec7e67/qwen2.5-0.5b-instruct-q4_k_m.gguf',
  filename: 'qwen-0.5b-74a4da8c.gguf',
  bytes: 491400032,
  sha256: '74a4da8c9fdbcd15bd1f6d01d621410d31c6fc00986f5eb687824e7b93d7a9db',
} as const;
export const gemmaSpec = {
  name: 'Gemma 4 E2B',
  url: 'https://huggingface.co/google/gemma-4-E2B-it-qat-q4_0-gguf/resolve/675cff42a74c774d6cb76f76d8eacb49b48c9b93/gemma-4-E2B_q4_0-it.gguf',
  filename: 'gemma-4-e2b-fa401b55.gguf',
  bytes: 3349516256,
  sha256: 'fa401b55b07ee70a54c6dae3903c783a6e65064312529ea57175cb5f8dec6634',
} as const;
export type Spec = typeof modelSpec | typeof gemmaSpec;
export type DownloadChoice = 'compact' | 'multilingual';
export const requiredSpace = (spec: Spec) => spec.bytes * 2 + 128 * 1024 * 1024;
export const spaceRequired = requiredSpace(modelSpec);
export type ModelSlot = 'staging' | 'installed';
export interface Files {
  prepare(): void;
  availableSpace(): number;
  stat(slot: ModelSlot): { size: number; stamp: number } | undefined;
  digest(slot: ModelSlot): Promise<string>;
  erase(slot: ModelSlot): void;
  promote(): Promise<void>;
  uri(): string;
  transfer(url: string, signal: AbortSignal, progress: (written: number) => void): Promise<void>;
}
type Failure = 'storage' | 'integrity' | 'transfer' | 'filesystem';
export type Installation =
  | { state: 'absent' | 'ready' | 'checking' | 'verifying' | 'removing' | 'cancelling' }
  | { state: 'downloading'; percent: number }
  | { state: 'error'; code: Failure };

const transferring = { state: 'downloading' } as const;
export type InstallationPhase = Installation | typeof transferring;

export class ModelStore {
  private files: Files;
  private listeners = new Set<() => void>();
  private info: Installation = { state: 'absent' };
  private verified?: number;
  private task?: Promise<void>;
  private cleanup?: Promise<void>;
  private controller?: AbortController;
  readonly spec: Spec;
  constructor(files: Files, spec: Spec = modelSpec) {
    this.spec = spec;
    this.files = files;
  }
  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  };
  snapshot = () => this.info;
  // React compares snapshots by identity. A status panel can ignore progress
  // without losing error codes or phase transitions. The meter reads snapshot.
  phase = (): InstallationPhase => (this.info.state === 'downloading' ? transferring : this.info);
  private set(info: Installation) {
    this.info = info;
    for (const listener of this.listeners) listener();
  }
  private async valid(slot: ModelSlot) {
    const before = this.files.stat(slot);
    if (!before || before.size !== this.spec.bytes) return false;
    const digest = await this.files.digest(slot);
    const after = this.files.stat(slot);
    return (
      digest.toLowerCase() === this.spec.sha256 &&
      before.size === after?.size &&
      before.stamp === after.stamp
    );
  }
  private async run(download: boolean, signal: AbortSignal) {
    let code: Failure = 'filesystem';
    try {
      this.files.prepare();
      this.files.erase('staging');
      const file = this.files.stat('installed');
      if (file) {
        if (this.verified === file.stamp && file.size === this.spec.bytes) return;
        this.set({ state: 'checking' });
        if (await this.valid('installed')) {
          this.verified = file.stamp;
          this.set({ state: 'ready' });
          return;
        }
        this.verified = undefined;
        this.files.erase('installed');
        if (!download) {
          this.set({ state: 'error', code: 'integrity' });
          return;
        }
      }
      if (!download || signal.aborted) {
        if (this.info.state !== 'error') this.set({ state: 'absent' });
        return;
      }
      if (this.files.availableSpace() < requiredSpace(this.spec)) {
        this.set({ state: 'error', code: 'storage' });
        return;
      }
      code = 'transfer';
      this.set({ state: 'downloading', percent: 0 });
      await this.files.transfer(this.spec.url, signal, (written) => {
        const percent = Math.max(0, Math.min(99, Math.floor((100 * written) / this.spec.bytes)));
        if (!signal.aborted && this.info.state === 'downloading' && percent !== this.info.percent)
          this.set({ state: 'downloading', percent });
      });
      if (signal.aborted) return;
      this.set({ state: 'verifying' });
      code = 'integrity';
      const valid = await this.valid('staging');
      if (signal.aborted) return;
      if (!valid) {
        this.set({ state: 'error', code });
        return;
      }
      code = 'filesystem';
      await this.files.promote();
      if (signal.aborted) {
        this.files.erase('installed');
        return;
      }
      const installed = this.files.stat('installed');
      if (!installed || installed.size !== this.spec.bytes)
        throw new Error('Incomplete installation');
      this.verified = installed.stamp;
      this.set({ state: 'ready' });
    } catch {
      if (!signal.aborted) this.set({ state: 'error', code });
    } finally {
      try {
        this.files.erase('staging');
        if (signal.aborted && this.info.state !== 'ready') this.set({ state: 'absent' });
      } catch {
        this.set({ state: 'error', code: 'filesystem' });
      }
    }
  }
  private begin(download: boolean) {
    if (this.cleanup) return this.cleanup;
    if (this.task) return this.task;
    const request = new AbortController();
    this.controller = request;
    this.task = this.run(download, request.signal).finally(() => {
      this.controller = undefined;
      this.task = undefined;
    });
    return this.task;
  }
  // Inspection never starts a transfer, including after an interrupted download.
  check = () => this.begin(false);
  install = () => this.begin(true);
  cancel = () => {
    if (!this.controller || !['downloading', 'verifying'].includes(this.info.state)) return;
    this.set({ state: 'cancelling' });
    this.controller.abort();
  };
  path() {
    if (this.cleanup || this.info.state !== 'ready' || this.verified === undefined) return;
    const file = this.files.stat('installed');
    if (file?.size === this.spec.bytes && file.stamp === this.verified) return this.files.uri();
  }
  remove(release: () => Promise<void>) {
    if (this.cleanup) return this.cleanup;
    this.controller?.abort();
    this.set({ state: 'removing' });
    this.cleanup = (async () => {
      try {
        await Promise.all([this.task, release()]);
        this.files.erase('staging');
        this.files.erase('installed');
        this.verified = undefined;
        this.set({ state: 'absent' });
      } catch {
        this.set({ state: 'error', code: 'filesystem' });
      }
    })().finally(() => {
      this.cleanup = undefined;
    });
    return this.cleanup;
  }
}
