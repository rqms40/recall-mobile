import { useCallback, useState, useSyncExternalStore } from 'react';
import { AppState, Platform } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { activeMode, providerStatus, type ProviderStatus } from './mode';
import { modelFor } from './local-model';
import { system } from './system';
import { chatLocale } from './dialogue';
import type { Preferences } from '../domain/memory';

// Check only for an explicit AI Chat session and only for the current
// language. A stale readiness result must never enable Send.
export function useChatProvider(
  preferences: Preferences | undefined,
  enabled: boolean,
  draft: string,
  busy: boolean,
): ProviderStatus {
  const mode = activeMode(preferences?.model, Platform.OS);
  const locale = chatLocale(draft);
  const { store: weights, provider: downloaded } = modelFor(preferences?.download);
  const phase = useSyncExternalStore(weights.subscribe, weights.phase).state;
  const [result, update] = useState<ProviderStatus & { locale: string; file: typeof downloaded }>();
  useFocusEffect(
    useCallback(() => {
      if (!enabled || mode === 'search') return;
      if (busy) return;
      if (mode === 'downloaded' && ['downloading', 'verifying', 'cancelling'].includes(phase)) {
        update({ mode, locale, file: downloaded, status: 'downloading' });
        return;
      }
      let check: AbortController | undefined;
      let timer: ReturnType<typeof setTimeout> | undefined;
      const refresh = () => {
        clearTimeout(timer);
        check?.abort();
        check = new AbortController();
        const { signal } = check;
        update(undefined);
        void providerStatus(mode, system, downloaded, locale, signal).then((status) => {
          if (!signal.aborted) {
            update({ ...status, locale, file: downloaded });
            if (status.status === 'busy') timer = setTimeout(refresh, 1500);
          }
        });
      };
      refresh();
      const listener = AppState.addEventListener('change', (next) => {
        if (next === 'active') refresh();
        else check?.abort();
      });
      return () => {
        clearTimeout(timer);
        check?.abort();
        listener.remove();
      };
    }, [enabled, busy, mode, locale, phase, downloaded]),
  );
  const current =
    enabled && result?.locale === locale && result.mode === mode && result.file === downloaded
      ? result
      : undefined;
  // Verifying a multi-gigabyte file can outlast the quick readiness probe.
  // Keep Send disabled and describe the actual work until the hash resolves.
  if (
    enabled &&
    (phase === 'checking' || phase === 'verifying') &&
    (mode === 'downloaded' || (mode === 'auto' && !current?.provider))
  )
    return { mode, checkingFile: true };
  return current ?? { mode };
}
