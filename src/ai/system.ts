import { requireOptionalNativeModule } from 'expo';
import { systemProvider, type NativeBridge } from './provider';
export const nativeBridge = requireOptionalNativeModule<
  NativeBridge & {
    copyPrivate?: (text: string) => Promise<boolean>;
    protectScreen?: (enabled: boolean) => void;
    preparePrivateDirectory?: () => string;
    dialogueCapacity?: () => 'ready' | 'low-memory' | 'unsupported';
    modelCapacity?: () => 'ready' | 'low-memory' | 'unsupported';
    addListener?: (event: 'memoryWarning', stop: () => void) => { remove(): void };
  }
>('RecallNative');
export const system = systemProvider(nativeBridge);
export function deviceLocale() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().locale;
  } catch {
    return 'en';
  }
}
