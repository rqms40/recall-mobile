import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Platform, StyleSheet, View, useWindowDimensions } from 'react-native';
import Animated, {
  type FrameInfo,
  useFrameCallback,
  useDerivedValue,
  useAnimatedStyle,
  useSharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { usePalette, s } from './glass';
import { finishLaunch, launchColor, reveal, useLaunch } from './launch';
import { motion } from './tokens';
import { afterPortrait } from './launch-frames';
import { flight, advanceFlight } from '../domain/rig';

const side = 160; // Matches expo-splash-screen imageWidth.

export function Opening({ children }: { children: ReactNode }) {
  const [mounted, setMounted] = useState(Platform.OS !== 'android');
  const { done, target } = useLaunch();
  const { animate } = usePalette();
  const { width, height } = useWindowDimensions();
  const [loaded, setLoaded] = useState(false);
  const position = useSharedValue(0);
  const travel = useDerivedValue(() => flight(position.value));
  const frames = useFrameCallback(
    useCallback(
      ({ timeSincePreviousFrame }: FrameInfo) => {
        'worklet';
        const current = position.get();
        if (current >= 1) return;
        const next = advanceFlight(current, timeSincePreviousFrame, motion.arrive);
        position.set(next);
        if (next === 1) scheduleOnRN(finishLaunch);
      },
      [position],
    ),
    false,
  );
  // Draw the background through the same translucent path from frame one.
  // This warms Android's blend shader while the bird is still centered.
  const backdrop = useAnimatedStyle(() => ({
    opacity: (254 / 255) * (1 - flight(Math.max(0, (travel.value - 0.7) / 0.3))),
  }));
  const move = useAnimatedStyle(() => ({
    transform: [
      { translateX: target ? (target.x - width / 2) * travel.value : 0 },
      { translateY: target ? (target.y - height / 2) * travel.value : 0 },
      { scale: target ? 1 + (target.width / side - 1) * travel.value : 1 },
    ],
  }));
  useEffect(() => {
    if (!loaded || done) return;
    reveal();
    // Avoid timing out Android's system splash transfer on a cold GPU. First
    // present just the matching portrait. Keep it mounted over the navigator.
    if (Platform.OS === 'android') return afterPortrait(() => setMounted(true));
  }, [loaded, done]);

  useEffect(() => {
    if (done || !target || !loaded) return;
    if (!animate) return finishLaunch();
    frames.setActive(true);
    return () => frames.setActive(false);
  }, [animate, done, loaded, target, frames]);
  return (
    <>
      {(mounted || done) && children}
      {!done && (
        <View
          style={[StyleSheet.absoluteFill, s.center]}
          accessible={false}
          importantForAccessibility="no-hide-descendants"
          accessibilityElementsHidden
        >
          <Animated.View
            style={[StyleSheet.absoluteFill, { backgroundColor: launchColor }, backdrop]}
          />
          <Animated.Image
            source={require('../../assets/splash.png')}
            fadeDuration={0}
            onLoad={() => setLoaded(true)}
            resizeMode="contain"
            style={[{ width: side, height: side }, move]}
          />
        </View>
      )}
    </>
  );
}
