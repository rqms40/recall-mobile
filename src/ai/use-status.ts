import { useCallback, useState } from 'react';
import { AppState } from 'react-native';
import { useFocusEffect } from 'expo-router';
import type { Provider, Readiness } from './provider';
import { deviceLocale } from './system';

export function useStatus(provider: Provider, enabled = true) {
  const [status, update] = useState<Readiness>();
  useFocusEffect(
    useCallback(() => {
      if (!enabled) {
        update(undefined);
        return;
      }
      let current = true;
      const check = () => {
        void provider
          .availability(deviceLocale())
          .then((state) => {
            if (current) update(state);
          })
          .catch(() => {
            if (current) update('unavailable');
          });
      };
      check();
      const listener = AppState.addEventListener('change', (s) => {
        if (s === 'active') check();
      });
      return () => {
        current = false;
        listener.remove();
      };
    }, [provider, enabled]),
  );
  return status;
}
