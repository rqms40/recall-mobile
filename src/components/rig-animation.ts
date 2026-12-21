import { useEffect } from 'react';
import { PixelRatio } from 'react-native';
import {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useFootwork } from './footwork';
import { motion } from './tokens';
import { joints, eyelid } from '../domain/rig';
import type { Pose } from '../domain/companion';

function swing(to: number, duration: number) {
  return withTiming(to, { duration, easing: Easing.inOut(Easing.sin) });
}
const settle = { mass: 0.75, damping: 19, stiffness: 184, overshootClamping: true };

type Joint = { value: number };
function useEye(unit: number, gaze: Joint, wide: Joint, blink: Joint, closed: Joint, wink?: Joint) {
  const eye = useAnimatedStyle(() => {
    const v = eyelid(blink.value, closed.value, wink?.value);
    return {
      opacity: v.alpha,
      transform: [
        { translateX: 2.5 * unit * gaze.value },
        { translateY: 5 * unit * gaze.value },
        { scaleY: Math.max(0.025, v.opening * wide.value) },
      ],
    };
  });
  const lid = useAnimatedStyle(() => {
    const v = eyelid(blink.value, closed.value, wink?.value);
    return { opacity: v.lid, transform: [{ translateY: v.drop * unit }] };
  });
  return { eye, lid };
}

export function useRig(pose: Pose, ready: boolean, unit: number, replay: number, word?: number) {
  const inhale = useSharedValue(0),
    blink = useSharedValue(0),
    wink = useSharedValue(0),
    nod = useSharedValue(0),
    tilt = useSharedValue(0),
    wing = useSharedValue(0),
    other = useSharedValue(0),
    air = useSharedValue(0),
    talk = useSharedValue(0),
    gaze = useSharedValue(0),
    wide = useSharedValue(1),
    closed = useSharedValue(0),
    twinkle = useSharedValue(0);
  // A full breath moves the crown by about six artwork units. Skip changes
  // smaller than a third of a device pixel, particularly on the tiny avatar.
  // Blinks, steps, head turns and gestures retain the display cadence.
  const subdivisions = Math.max(5, Math.ceil(unit * 6 * PixelRatio.get() * 3));
  const breath = useDerivedValue(() => Math.round(inhale.value * subdivisions) / subdivisions);
  const asleep = pose === 'sleeping';
  useEffect(() => {
    if (!ready) return;
    const duration = asleep ? 3100 : motion.breathe;
    inhale.value = withRepeat(
      withSequence(
        swing(1, duration),
        swing(0, duration + 110),
        withDelay(asleep ? 850 : 400, swing(0, 30)),
      ),
      -1,
    );
    blink.value = asleep
      ? swing(0, 190)
      : withSequence(
          swing(0, 160),
          withRepeat(withSequence(withDelay(3950, swing(1, 110)), swing(0, 165)), -1),
        );
    return () => {
      cancelAnimation(blink);
      cancelAnimation(inhale);
    };
  }, [ready, asleep, inhale, blink]);

  useEffect(() => {
    if (!ready) return;
    const target = joints(pose);
    const hello = pose === 'greeting',
      excited = pose === 'saved' || pose === 'tapped',
      thinking = pose === 'thinking';
    tilt.value = thinking
      ? withSequence(
          swing(target.tilt, 340),
          withRepeat(withSequence(swing(-2, 730), swing(-7, 860)), -1),
        )
      : withSpring(target.tilt, settle);
    wink.value =
      pose === 'tapped'
        ? withSequence(swing(0, 110), withDelay(150, swing(1, 115)), withDelay(125, swing(0, 175)))
        : swing(0, 145);
    nod.value =
      pose === 'speaking'
        ? withRepeat(withSequence(swing(0.48, 360), swing(-0.22, 370), swing(0, 230)), -1)
        : pose === 'chatting'
          ? withSequence(swing(1, 195), swing(-0.35, 235), swing(0.72, 205), swing(0, 260))
          : pose === 'listening'
            ? withSequence(swing(0.45, 235), swing(0, 310))
            : pose === 'answering'
              ? withSequence(swing(0.73, 255), swing(0, 320))
              : swing(0, 230);
    gaze.value = swing(target.gaze, 215);
    wide.value = swing(target.eyes, 205);
    closed.value = swing(target.rest, asleep ? 630 : 270);
    wing.value = hello
      ? withSequence(
          swing(-19, 290),
          swing(5, 225),
          swing(-18, 210),
          swing(4, 225),
          swing(target.left, 380),
        )
      : excited
        ? withSequence(swing(8, 210), swing(-21, 185), swing(4, 180), swing(target.left, 285))
        : withSpring(target.left, settle);
    other.value = excited
      ? withSequence(swing(-30, 210), swing(-3, 185), swing(-23, 180), swing(0, 280))
      : withSpring(target.right, settle);
    air.value = excited
      ? withSequence(
          withTiming(1, { duration: 215, easing: Easing.out(Easing.quad) }),
          withTiming(0, { duration: 260, easing: Easing.in(Easing.quad) }),
        )
      : pose === 'remembering'
        ? withSequence(swing(0.39, 200), swing(0, 265))
        : swing(0, 235);
    talk.value =
      pose === 'speaking'
        ? withRepeat(
            withSequence(swing(0.85, 125), swing(0, 150), swing(0.6, 115), swing(0, 205)),
            -1,
          )
        : pose === 'answering' || pose === 'tapped' || pose === 'chatting'
          ? withSequence(
              swing(1, 145),
              swing(0, 165),
              swing(0.76, 175),
              swing(0, 185),
              swing(0.94, 145),
              swing(0, 165),
            )
          : swing(0, 175);
    twinkle.value =
      excited || pose === 'remembering'
        ? withSequence(swing(1, 210), withDelay(280, swing(0, 275)))
        : swing(0, 175);
    return () => {
      // Cancellation preserves the sampled value. No joint is reset to a
      // neutral transform between consecutive poses or repeated taps.
      for (const v of [wink, nod, tilt, gaze, wide, closed, wing, other, air, talk, twinkle])
        cancelAnimation(v);
    };
  }, [
    pose,
    ready,
    replay,
    wink,
    nod,
    air,
    closed,
    tilt,
    gaze,
    wide,
    wing,
    other,
    talk,
    twinkle,
    asleep,
  ]);

  // Word ranges come from the speech engine. The continuous movement above
  // is only for engines without range callbacks. Both stop with playback.
  useEffect(() => {
    if (!ready || pose !== 'speaking' || !word) return;
    talk.set(withSequence(swing(word % 3 === 0 ? 1 : 0.76, 76), swing(0, 135)));
    if (word % 4 === 0) nod.set(withSequence(swing(0.55, 145), swing(-0.05, 210)));
  }, [pose, ready, word, talk, nod]);
  const root = useAnimatedStyle(() => ({ transform: [{ translateY: -22 * unit * air.value }] }));
  const head = useAnimatedStyle(() => ({
    transform: [
      { translateY: (12 * closed.value - 3.5 * breath.value + 8 * nod.value) * unit },
      { rotate: tilt.value + 'deg' },
    ],
  }));
  const crest = useAnimatedStyle(() => ({
    transform: [
      { rotate: 2.5 * breath.value - 6 * air.value + 4 * closed.value - 8 * nod.value + 'deg' },
    ],
  }));
  const left = useAnimatedStyle(() => ({
    transform: [{ rotate: wing.value - breath.value * 1.4 + 'deg' }],
  }));
  const right = useAnimatedStyle(() => ({
    transform: [{ rotate: other.value - breath.value * 1.2 + 'deg' }],
  }));
  const leftEye = useEye(unit, gaze, wide, blink, closed);
  const rightEye = useEye(unit, gaze, wide, blink, closed, wink);
  const jaw = useAnimatedStyle(() => ({
    opacity: 1 - closed.value,
    transform: [{ scaleY: 1 - talk.value * 0.19 - closed.value * 0.56 }],
  }));
  const beak = useAnimatedStyle(() => ({
    transform: [
      { translateY: unit * (closed.value * 4 - talk.value * 1.7) },
      { rotate: talk.value * -2.5 + 'deg' },
      { scaleY: 1 + talk.value * 0.115 },
    ],
  }));
  const stars = useAnimatedStyle(() => ({
    opacity: twinkle.value,
    transform: [
      { scale: 0.62 + twinkle.value * 0.38 },
      { rotate: 12 * twinkle.value - 12 + 'deg' },
    ],
  }));
  const feet = useFootwork(pose, ready, unit, air, breath, replay);
  return { root, head, crest, left, right, leftEye, rightEye, jaw, beak, stars, feet };
}
