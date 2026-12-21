import type { Pose } from './companion.ts';

// SVG units. The gesture target includes enough space for the kicking toes,
// wing tips and moving crest. Foot positions are relative to the same ground.
export const canvas = { size: 552, x: 26, y: 48 };
// Limit travel per displayed frame without slowing a normal 60/120 Hz display.
// A cold graphics pipeline can otherwise consume the whole transition in one frame.
export function advanceFlight(fraction: number, elapsed: number | null, duration: number) {
  'worklet';
  return Math.min(1, fraction + Math.max(0, Math.min(elapsed ?? 0, 32)) / duration);
}
export function flight(fraction: number) {
  'worklet';
  return fraction * fraction * (3 - 2 * fraction);
}
export const pivots = {
  left: [156, 292],
  right: [333, 299],
  head: [245, 277],
  crest: [246, 64],
  eyeLeft: [174, 185],
  eyeRight: [314, 185],
  lidLeft: [174, 185],
  lidRight: [314, 185],
  jaw: [243, 212],
  beak: [242, 185],
  footUp: [176, 431],
  footDown: [303, 458],
} as const;

// Targets are absolute angles. Retarget the joint itself on interruption,
// without changing a multiplier under a still-moving wing.
export function joints(pose: Pose) {
  const tilt = {
    idle: -3,
    listening: -9,
    greeting: 7,
    thinking: -7,
    chatting: -5,
    speaking: 3,
    unsure: 12,
    saved: 4,
    remembering: 3,
    tapped: -10,
    answering: -2,
    sleeping: 9,
  }[pose];
  return {
    tilt,
    gaze: pose === 'thinking' ? -1 : pose === 'listening' ? 0.58 : pose === 'unsure' ? -0.45 : 0,
    eyes:
      pose === 'speaking' ? 1.04 : pose === 'remembering' ? 1.054 : pose === 'unsure' ? 1.03 : 1,
    rest: pose === 'sleeping' ? 1 : 0,
    left: pose === 'thinking' ? -12 : pose === 'listening' ? -17 : pose === 'sleeping' ? -29 : -23,
    right:
      pose === 'thinking'
        ? -12
        : pose === 'unsure'
          ? -6
          : pose === 'chatting' || pose === 'speaking'
            ? -9
            : 0,
  };
}
export function shouldAnimate(enabled: boolean, active: boolean, focused: boolean) {
  return enabled && active && focused;
}
export function expression(request: Pose, playing: boolean, asleep: boolean): Pose {
  if (playing && request !== 'speaking' && request !== 'listening' && request !== 'thinking')
    return 'tapped';
  if (asleep && request === 'idle') return 'sleeping';
  return request;
}

// The dark curves in the original illustration are separate eyelids.
// Keep each one under its own eye until that side is nearly closed.
export function eyelid(blink: number, sleep: number, wink = 0) {
  'worklet';
  const shut = Math.min(1, Math.max(0, blink, sleep, wink));
  return {
    opening: 1 - shut,
    alpha: Math.min(1, (1 - shut) * 1.6),
    lid: Math.max(0, (shut - 0.55) / 0.45),
    drop: (1 - shut) * -7,
  };
}

export function foot(side: -1 | 1, raised: boolean, stride: number, air: number) {
  'worklet';
  const lift = Math.max(0, -side * stride);
  const ratio = Math.max(0, Math.min(1, (lift - (raised ? 0.34 : 0.45)) / 0.2));
  const blend = ratio * ratio * (3 - 2 * ratio);
  const reach = 53 + 21 * lift;
  return {
    opacity: raised ? blend : 1 - blend,
    x: 250 + side * reach - (raised ? 176 : 303),
    y: (raised ? 27 : 0) - 27 * lift - 10 * air,
    angle: side * ((raised ? 12 * (1 - lift) : 12 * lift) + 8 * air),
    scaleX: raised ? -side : side,
    scaleY: raised ? 0.63 + 0.37 * lift : 1 + 0.24 * lift - 0.09 * air,
  };
}

export function balance(stride: number, engaged: number, breath: number) {
  'worklet';
  return { x: 7 * stride * engaged, y: -4 * Math.abs(stride) * engaged - 2 * breath };
}
