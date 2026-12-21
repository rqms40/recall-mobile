import { useEffect } from 'react';
import {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import type { Pose } from '../domain/companion';
import { balance, foot } from '../domain/rig';

function steps(pose: Pose) {
  const move = (lift: number, duration: number) =>
    withTiming(lift, { duration, easing: Easing.inOut(Easing.sin) });
  switch (pose) {
    case 'greeting':
      return withSequence(
        move(1, 165),
        move(0, 235),
        move(-0.86, 235),
        move(0, 210),
        move(1, 245),
        move(0, 300),
      );
    case 'idle':
      return withSequence(
        move(0, 315),
        withRepeat(
          withSequence(
            withDelay(3100, move(0.82, 365)),
            move(0, 310),
            withDelay(3400, move(-0.77, 365)),
            move(0, 320),
          ),
          -1,
        ),
      );
    case 'tapped':
    case 'saved':
      return withSequence(move(1.14, 215), move(0, 260), move(-0.85, 210), move(0, 230));
    case 'thinking':
    case 'unsure':
      return withSequence(move(-0.77, 250), move(0, 240));
    case 'remembering':
      return withSequence(move(1, 215), move(0, 250));
    case 'chatting':
      return withSequence(move(-0.6, 240), move(0, 205), move(0.65, 260), move(0, 300));
    case 'listening':
      return withSequence(move(0.69, 280), move(0, 320));
    default:
      return move(0, 310);
  }
}

function useToes(
  side: -1 | 1,
  raised: boolean,
  unit: number,
  stride: SharedValue<number>,
  air: SharedValue<number>,
) {
  return useAnimatedStyle(() => {
    const v = foot(side, raised, stride.value, air.value);
    return {
      opacity: v.opacity,
      transform: [
        { translateX: v.x * unit },
        { translateY: v.y * unit },
        { rotate: v.angle + 'deg' },
        { scaleX: v.scaleX },
        { scaleY: v.scaleY },
      ],
    };
  });
}

export function useFootwork(
  pose: Pose,
  running: boolean,
  unit: number,
  air: SharedValue<number>,
  breath: Pick<SharedValue<number>, 'value'>,
  replay: number,
) {
  // The resting drawing has its left foot up. The initial live pose is exactly
  // that drawing. Lean into a step only after the images are visible.
  const stride = useSharedValue(1);
  const engaged = useSharedValue(0);
  useEffect(() => {
    if (!running) return;
    engaged.value = withTiming(1, { duration: 260 });
    return () => cancelAnimation(engaged);
  }, [running, engaged]);
  useEffect(() => {
    if (!running) return;
    stride.value = steps(pose);
    return () => cancelAnimation(stride);
  }, [pose, running, stride, replay]);
  const lean = useAnimatedStyle(() => {
    const { x, y } = balance(stride.value, engaged.value, breath.value);
    return { transform: [{ translateX: x * unit }, { translateY: y * unit }] };
  });
  const leftPlanted = useToes(-1, false, unit, stride, air);
  const leftRaised = useToes(-1, true, unit, stride, air);
  const rightPlanted = useToes(1, false, unit, stride, air);
  const rightRaised = useToes(1, true, unit, stride, air);
  return { lean, leftPlanted, leftRaised, rightPlanted, rightRaised };
}
