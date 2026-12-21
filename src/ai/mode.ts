import type { Provider, Readiness } from './provider.ts';
export const modes = {
  auto: 'Automatic',
  system: 'System AI',
  downloaded: 'Downloaded AI',
  search: 'Search only',
} as const;
export type Mode = keyof typeof modes;

// ML Kit may report device and performance diagnostics to Google. Android
// starts without querying the SDK until the user explicitly enables it.
export function activeMode(saved: Mode | undefined, platform: string): Mode {
  return saved ?? (platform === 'ios' ? 'auto' : 'search');
}
export const usesSystem = (mode: Mode) => mode === 'system' || mode === 'auto';
export function needsSystemNotice(platform: string, current: Mode, next: Mode) {
  return platform === 'android' && !usesSystem(current) && usesSystem(next);
}

async function check(provider: Provider, locale: string, signal: AbortSignal): Promise<Readiness> {
  if (signal.aborted) return 'unavailable';
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stop: () => void;
  const deadline = new Promise<Readiness>((resolve) => {
    stop = () => resolve('unavailable');
    timer = setTimeout(stop, 4000);
    signal.addEventListener('abort', stop, { once: true });
  });
  try {
    const status = await Promise.race([provider.availability(locale), deadline]);
    return signal.aborted ? 'unavailable' : status;
  } catch {
    return 'unavailable';
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', stop!);
  }
}

export type ProviderStatus = {
  mode: Mode;
  provider?: Provider;
  status?: Readiness;
  checkingFile?: true;
};
export async function providerStatus(
  mode: Mode,
  system: Provider,
  downloaded: Provider,
  locale: string,
  signal: AbortSignal,
): Promise<ProviderStatus> {
  if (mode === 'search') return { mode };
  if (usesSystem(mode)) {
    const status = await check(system, locale, signal);
    if (status === 'ready') return { mode, provider: system, status };
    if (mode === 'system' || signal.aborted) return { mode, status };
  }
  const status = await check(downloaded, locale, signal);
  return status === 'ready' ? { mode, provider: downloaded, status } : { mode, status };
}

export async function chooseProvider(...args: Parameters<typeof providerStatus>) {
  return (await providerStatus(...args)).provider;
}
