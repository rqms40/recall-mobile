import { Directory, File, Paths } from 'expo-file-system';
import { privateDirectory } from '../storage/directory';
import { nativeBridge } from './system';
import {
  modelSpec,
  gemmaSpec,
  ModelStore,
  type ModelSlot,
  type Spec,
  type DownloadChoice,
} from './model-store';
import { ModelError } from './provider';
import { selectionSchema } from './rag';
import { completedText, downloadedProvider, type Inference } from './downloaded';

let folder: Directory | undefined;
function storage(spec: Spec) {
  function file(slot: ModelSlot) {
    folder ??= privateDirectory();
    return new File(folder, spec.filename + (slot === 'staging' ? '.part' : ''));
  }

  return new ModelStore(
    {
      prepare() {
        folder ??= privateDirectory();
      },
      availableSpace: () => Paths.availableDiskSpace,
      stat(slot) {
        const item = file(slot);
        if (!item.exists) return;
        return { size: item.size, stamp: item.modificationTime ?? 0 };
      },
      digest: (slot) => file(slot).digest('SHA-256'),
      erase(slot) {
        const item = file(slot);
        if (item.exists) item.delete();
      },
      promote: () => file('staging').move(file('installed')),
      uri: () => file('installed').uri,
      async transfer(url, signal, report) {
        await File.downloadFileAsync(url, file('staging'), {
          signal,
          onProgress: ({ bytesWritten }) => report(bytesWritten),
        });
      },
    },
    spec,
  );
}
export const weights = storage(modelSpec);
export const multilingual = storage(gemmaSpec);
export const capacity = () => nativeBridge?.modelCapacity?.() ?? 'unsupported';
export const largeCapacity = () => nativeBridge?.dialogueCapacity?.() ?? 'unsupported';
// The QA callback sees only arrival of the first token. Ordinary AI Chat
// streams through the dialogue screen before UI publication.
export async function openDecoder(path: string, onFirstText?: () => void): Promise<Inference> {
  const { initLlama } = await import('llama.rn');
  const context = await initLlama({
    model: path,
    n_ctx: 2048,
    n_batch: 64,
    n_ubatch: 32,
    n_threads: 3,
    n_gpu_layers: 0,
    use_mmap: true,
    use_mlock: false,
  });
  return {
    async answer(request, progress) {
      if (request.task === 'dialogue') {
        const { messages, maxTokens } = request;
        const formatted = await context.getFormattedChat(messages, undefined, {
          enable_thinking: false,
        });
        const { tokens } = await context.tokenize(formatted.prompt);
        if (tokens.length + maxTokens + 16 > 2048) throw new ModelError('invalid');
        let first = onFirstText;
        const result = await context.completion(
          {
            messages,
            enable_thinking: false,
            temperature: 0,
            n_predict: maxTokens,
            stop: ['<|im_end|>', '<|endoftext|>', '<end_of_turn>'],
          },
          ({ token }) => {
            if (first && token.trim()) {
              first();
              first = undefined;
            }
            progress?.token?.(token);
          },
        );
        return completedText(result);
      }
      if (request.task === 'reply') {
        let first = onFirstText;
        const result = await context.completion(
          {
            messages: [{ role: 'user', content: request.prompt }],
            temperature: 0,
            n_predict: request.maxTokens,
            stop: ['<|im_end|>', '<|endoftext|>'],
          },
          onFirstText
            ? ({ token }) => {
                if (first && token.trim()) {
                  first();
                  first = undefined;
                }
              }
            : undefined,
        );
        return result.text;
      }
      const result = await context.completion({
        messages: [
          { role: 'system', content: 'Extract evidence. Return only valid JSON.' },
          { role: 'user', content: request.prompt },
        ],
        temperature: 0,
        n_predict: request.maxTokens,
        stop: ['<|im_end|>', '<|endoftext|>'],
        response_format: {
          type: 'json_schema',
          json_schema: { strict: true, schema: selectionSchema(request) },
        },
      });
      return result.text;
    },
    cancel: () => context.stopCompletion(),
    release: () => context.release(),
  };
}
export const downloaded = downloadedProvider(weights, capacity, openDecoder);
export const gemma = downloadedProvider(multilingual, largeCapacity, openDecoder);
const models = {
  compact: { store: weights, provider: downloaded, capacity },
  multilingual: { store: multilingual, provider: gemma, capacity: largeCapacity },
};
export const modelFor = (choice: DownloadChoice = 'compact') => models[choice];
export const removeOne = (choice: DownloadChoice) => {
  const { store, provider } = modelFor(choice);
  return store.remove(provider.release);
};
export const removeWeights = () => Promise.all([removeOne('compact'), removeOne('multilingual')]);
