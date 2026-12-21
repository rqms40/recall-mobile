import * as SplashScreen from 'expo-splash-screen';
import { useSyncExternalStore } from 'react';
import { Appearance } from 'react-native';
import { colors } from './tokens';

void SplashScreen.preventAutoHideAsync().catch(() => {});
// A native crossfade would expose two macaws. The overlay moves the only
// visible portrait from the OS splash to the measured greeting instead.
SplashScreen.setOptions({ fade: false, duration: 0 });
export const launchColor = Appearance.getColorScheme() === 'dark' ? colors.navy : colors.sky;

type Destination = { x: number; y: number; width: number };
type Launch = { done: boolean; target?: Destination };
let state: Launch = { done: false };
let hidden = false;
let fallback: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const current = () => state;
const complete = () => state.done;
export const useLaunch = () => useSyncExternalStore(subscribe, current);
export const useLaunched = () => useSyncExternalStore(subscribe, complete);

function publish(next: Launch) {
  state = next;
  listeners.forEach((listener) => listener());
}

export function landAt(x: number, y: number, width: number, height: number) {
  if (state.done || state.target || width <= 0 || height <= 0) return;
  // Once we have a destination, the short missing-screen timer must not
  // cut off a slow first render (for example, cold shader compilation).
  clearTimeout(fallback);
  fallback = setTimeout(finishLaunch, 8000);
  publish({ done: false, target: { x: x + width / 2, y: y + height / 2, width } });
}

export function reveal() {
  if (!hidden) SplashScreen.hide();
  hidden = true;
}

export function finishLaunch() {
  if (state.done) return;
  clearTimeout(fallback);
  publish({ done: true });
  reveal();
}

// A deep link, a damaged asset or the storage retry screen can bypass the greeting.
export function onRootLayout() {
  if (!state.done && !fallback) fallback = setTimeout(finishLaunch, 2000);
}
