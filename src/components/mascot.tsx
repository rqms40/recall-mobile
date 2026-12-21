import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Image, Pressable, StyleSheet, View, type ImageStyle } from 'react-native';
import { useIsFocused } from 'expo-router';
import { selectionAsync } from 'expo-haptics';
import Svg, { Path } from 'react-native-svg';
import Animated from 'react-native-reanimated';
import layout from '../../assets/macaw/layout.json';
import { type Pose } from '../domain/companion';
import { canvas, expression, pivots, shouldAnimate } from '../domain/rig';
import { landAt, useLaunched } from './launch';
import { useRig } from './rig-animation';
import { usePalette } from './glass';
import { colors, motion } from './tokens';

const art = {
  body: require('../../assets/macaw/body.png'),
  head: require('../../assets/macaw/head.png'),
  crest: require('../../assets/macaw/crest.png'),
  left: require('../../assets/macaw/left.png'),
  right: require('../../assets/macaw/right.png'),
  beak: require('../../assets/macaw/beak.png'),
  jaw: require('../../assets/macaw/jaw.png'),
  eyeLeft: require('../../assets/macaw/eyeLeft.png'),
  eyeRight: require('../../assets/macaw/eyeRight.png'),
  lidLeft: require('../../assets/macaw/lidLeft.png'),
  lidRight: require('../../assets/macaw/lidRight.png'),
  footDown: require('../../assets/macaw/footDown.png'),
  footUp: require('../../assets/macaw/footUp.png'),
};
type Part = keyof typeof art;
const copies = Object.keys(art).length + 2;
const resting = require('../../assets/splash.png');

export function Star({ size = 20, color = colors.gold }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path
        fill={color}
        d="M11 1Q12 -1 13 1C14.7 8 16 9.5 23 11Q25 12 23 13C16 14.5 14.7 16 13 23Q12 25 11 23C9.3 16 8 14.5 1 13Q-1 12 1 11C8 9.5 9.3 8 11 1"
      />
    </Svg>
  );
}

function usePose(request: Pose) {
  const focused = useIsFocused();
  const { animate } = usePalette();
  const [active, setActive] = useState(AppState.currentState === 'active');
  const [replay, setReplay] = useState(0);
  const [asleep, setAsleep] = useState(false);
  const running = shouldAnimate(animate, active, focused);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => setActive(s === 'active'));
    return () => sub.remove();
  }, []);
  // Discard the outstanding tap immediately when the conversation takes over.
  if (
    replay &&
    (!running || request === 'listening' || request === 'thinking' || request === 'speaking')
  )
    setReplay(0);
  useEffect(() => {
    if (!replay) return;
    const timer = setTimeout(() => setReplay(0), 1000);
    return () => clearTimeout(timer);
  }, [replay]);
  const idle = running && !replay && request === 'idle';
  if (asleep && !idle) setAsleep(false);
  useEffect(() => {
    if (!idle) return;
    const timer = setTimeout(() => setAsleep(true), motion.sleepAfter);
    return () => clearTimeout(timer);
  }, [idle]);
  return {
    running,
    replay,
    pose: expression(request, !!replay, asleep),
    play: () => {
      setReplay(Date.now());
      void selectionAsync().catch(() => {});
    },
  };
}

function bounds(name: Part, unit: number): ImageStyle {
  const { left, top, width, height } = layout[name];
  const px = (unit * 500) / 720;
  const pivot = name === 'body' ? undefined : pivots[name];
  return {
    position: 'absolute',
    left: left * px,
    top: top * px,
    width: width * px,
    height: height * px,
    ...(pivot
      ? { transformOrigin: [pivot[0] * unit - left * px, pivot[1] * unit - top * px, 0] }
      : {}),
  };
}

function Rig({
  unit,
  pose,
  replay,
  word,
  onReady,
}: {
  unit: number;
  pose: Pose;
  replay: number;
  word?: number;
  onReady?: () => void;
}) {
  const [ready, setReady] = useState(false);
  const loaded = useRef(new Set<string>());
  const part = useMemo(
    () =>
      function sprite(
        name: Part,
        style?: React.ComponentProps<typeof Animated.Image>['style'],
        instance: string = name,
      ) {
        const onLoad = () => {
          loaded.current.add(instance);
          if (loaded.current.size === copies) setReady(true);
        };
        return (
          <Animated.Image
            source={art[name]}
            style={[bounds(name, unit), style]}
            resizeMode="stretch"
            fadeDuration={0}
            onLoad={onLoad}
            accessible={false}
          />
        );
      },
    [unit],
  );
  useEffect(() => {
    if (ready) onReady?.();
  }, [onReady, ready]);
  const launched = useLaunched();
  const rig = useRig(pose, ready && launched, unit, replay, word);
  return (
    <>
      {!ready && (
        <Image
          source={resting}
          style={layer}
          accessible={false}
          onLoad={onReady}
          fadeDuration={0}
        />
      )}
      <Animated.View style={[layer, rig.root, { opacity: ready ? 1 : 0 }]}>
        <Animated.View style={[layer, rig.feet.lean]}>
          {part('left', rig.left)}
          {part('body')}
        </Animated.View>
        {part('footDown', rig.feet.rightPlanted, 'rightFoot')}
        {part('footDown', rig.feet.leftPlanted, 'leftFoot')}
        {part('footUp', rig.feet.rightRaised, 'rightToes')}
        {part('footUp', rig.feet.leftRaised, 'leftToes')}
        <Animated.View style={[layer, rig.feet.lean]}>
          {part('right', rig.right)}
          <Animated.View
            style={[
              layer,
              { transformOrigin: [pivots.head[0] * unit, pivots.head[1] * unit, 0] },
              rig.head,
            ]}
          >
            {part('crest', rig.crest)}
            {part('head')}
            {part('jaw', rig.jaw)}
            {part('lidLeft', rig.leftEye.lid)}
            {part('lidRight', rig.rightEye.lid)}
            {part('eyeLeft', rig.leftEye.eye)}
            {part('eyeRight', rig.rightEye.eye)}
            {part('beak', rig.beak)}
          </Animated.View>
        </Animated.View>
      </Animated.View>
      <Animated.View style={[{ position: 'absolute', right: 0, top: 0 }, rig.stars]}>
        <Star size={81 * unit} />
        <Star size={45 * unit} />
      </Animated.View>
    </>
  );
}
const layer = { ...StyleSheet.absoluteFill, width: '100%', height: '100%' } as const;

export const Mascot = memo(function Mascot({
  size,
  state = 'idle',
  word,
  greeting = false,
}: {
  size: number;
  state?: Pose;
  word?: number;
  greeting?: boolean;
}) {
  const portrait = useRef<React.ComponentRef<typeof View>>(null);
  const launched = useLaunched();
  const waiting = greeting && !launched;
  const measure = useCallback(() => portrait.current?.measureInWindow(landAt), []);
  const onReady = waiting ? measure : undefined;
  const { pose, running, play, replay } = usePose(state);
  const unit = size / canvas.size;
  return (
    <Pressable
      accessibilityRole={running ? 'button' : 'image'}
      style={{ width: size, height: size, opacity: waiting ? 0 : 1 }}
      onPress={running ? play : undefined}
      accessibilityLabel={running ? 'Play with the macaw' : 'Recall macaw'}
    >
      <View
        ref={portrait}
        collapsable={false}
        pointerEvents="none"
        style={{
          position: 'absolute',
          width: unit * 500,
          height: unit * 500,
          left: canvas.x * unit,
          top: canvas.y * unit,
        }}
      >
        {running ? (
          <Rig unit={unit} pose={pose} replay={replay} word={word} onReady={onReady} />
        ) : (
          <Image
            source={resting}
            style={layer}
            fadeDuration={0}
            accessible={false}
            onLoad={onReady}
          />
        )}
      </View>
    </Pressable>
  );
});
