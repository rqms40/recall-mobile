import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  BackHandler,
  ScrollView,
  View,
  useWindowDimensions,
} from 'react-native';
import { useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  Bike,
  Bookmark,
  ChevronDown,
  ChevronLeft,
  Coffee,
  KeyRound,
  Search,
  Check,
  FileText,
} from 'lucide-react-native';
import Animated, {
  Easing,
  interpolate,
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import { examples, tourPage, type Step } from '../domain/tour';
import { Mascot, Star } from './mascot';
import { Primary, Sky, Tap, Txt, s, usePalette } from './glass';
import { motion, shadow } from './tokens';

const Shape = Animated.createAnimatedComponent(Path);
const subjects = { Keys: KeyRound, Coffee, Bike };
const stages = [0, 1, 2, 3] as const;

export function Tour({ onDone, replay = false }: { onDone: () => void; replay?: boolean }) {
  const p = usePalette();
  const insets = useSafeAreaInsets();
  const { width, height, fontScale } = useWindowDimensions();
  const [step, go] = useState<Step>(0);
  const [example, choose] = useState<(typeof examples)[number]>(examples[0]);
  const [expanded, expand] = useState(false);
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const page = tourPage(step, example);
  const Icon = ([subjects[example.name], Bookmark, Search, Check] as const)[step];
  const size = Math.round(Math.max(116, Math.min(204, width * 0.52, height * 0.235)));
  const back = useCallback(() => {
    if (!step) return false;
    expand(false);
    go(stages[step - 1] ?? 0);
    return true;
  }, [step]);
  useFocusEffect(
    useCallback(() => {
      const sub = BackHandler.addEventListener('hardwareBackPress', back);
      return () => sub.remove();
    }, [back]),
  );
  const progress = useSharedValue(0);
  const reveal = useSharedValue(1);
  const first = useRef(true);
  useEffect(() => {
    scroll.current?.scrollTo({ y: 0, animated: false });
    if (first.current) {
      first.current = false;
      return;
    }
    if (p.reader)
      AccessibilityInfo.announceForAccessibility(`Step ${step + 1} of 4. ${page.title}`);
    if (!p.animate) {
      progress.set(step);
      reveal.set(1);
      return;
    }
    progress.set(withTiming(step, { duration: 440, easing: Easing.inOut(Easing.cubic) }));
    reveal.set(0);
    reveal.set(withTiming(1, { duration: motion.settle, easing: Easing.out(Easing.cubic) }));
  }, [page.title, step, p.reader, p.animate, progress, reveal]);
  // Keep one bird and one continuous silhouette while the lesson changes.
  const shape = useAnimatedProps(() => {
    const t = progress.get();
    const a = interpolate(t, [0, 1, 2, 3], [42, 10, 65, 28]);
    const b = interpolate(t, [0, 1, 2, 3], [24, 58, 8, 34]);
    const c = interpolate(t, [0, 1, 2, 3], [88, 38, 68, 80]);
    return {
      d: `M110 12 C${220 - a} 0 214 ${b} 214 104 C214 ${210 - b} ${155 + a} 202 110 202 C${c} 202 6 ${165 + b / 2} 6 104 C6 ${a} ${b} 12 110 12Z`,
    };
  });
  const constellation = useAnimatedStyle(() => ({
    transform: [{ rotate: `${progress.get() * 64}deg` }],
  }));
  const enter = useAnimatedStyle(() => ({
    opacity: reveal.get(),
    transform: [{ translateY: 12 * (1 - reveal.get()) }],
  }));
  const marker = useAnimatedStyle(() => ({ transform: [{ translateX: progress.get() * 30 }] }));
  const card = useAnimatedStyle(() => ({
    borderRadius: interpolate(progress.get(), [0, 1, 2, 3], [24, 16, 30, 18]),
  }));
  return (
    <View style={[s.grow, { backgroundColor: p.base }]}>
      <Sky hero />
      <View
        style={[
          s.grow,
          {
            paddingTop: Math.max(12, insets.top + 4),
            paddingHorizontal: Math.max(insets.left, insets.right),
            paddingBottom: Math.max(12, insets.bottom),
            alignSelf: 'center',
            maxWidth: 540,
            width: '100%',
          },
        ]}
      >
        <View style={[s.spread, { paddingHorizontal: 16, minHeight: 52 }]}>
          <View style={{ width: 64 }}>
            {step === 0 ? (
              fontScale <= 1.2 && (
                <Txt weight={700} color={p.accent} size={17}>
                  Recall
                </Txt>
              )
            ) : (
              <Tap
                accessibilityLabel="Previous step"
                onPress={back}
                style={[s.round, { backgroundColor: p.solid }]}
              >
                <ChevronLeft color={p.accent} size={24} />
              </Tap>
            )}
          </View>
          <View
            accessible
            accessibilityLabel={`Step ${step + 1} of 4`}
            style={{ flexDirection: 'row', gap: 6 }}
          >
            {stages.map((i) => (
              <View
                key={i}
                style={{
                  width: 24,
                  height: 6,
                  borderRadius: 3,
                  backgroundColor: i < step ? p.accent : p.edge,
                }}
              />
            ))}
            <Animated.View
              style={[
                {
                  position: 'absolute',
                  width: 24,
                  height: 6,
                  borderRadius: 3,
                  backgroundColor: p.accent,
                },
                marker,
              ]}
            />
          </View>
          <Tap
            onPress={onDone}
            accessibilityLabel={replay ? 'Close tour' : 'Skip tour'}
            style={[s.center, { minWidth: 64, minHeight: 48 }]}
          >
            <Txt weight={700} size={15} color={p.accent}>
              {replay ? 'Close' : 'Skip'}
            </Txt>
          </Tap>
        </View>
        <ScrollView
          ref={scroll}
          style={s.grow}
          contentInsetAdjustmentBehavior="never"
          onContentSizeChange={() => {
            if (expanded && !p.reader) scroll.current?.scrollToEnd({ animated: p.animate });
          }}
          contentContainerStyle={{
            flexGrow: 1,
            justifyContent: 'center',
            paddingHorizontal: 24,
            paddingVertical: 16,
            gap: 18,
          }}
        >
          <View style={[s.center, { height: size * 1.14 }]}>
            <Animated.View
              pointerEvents="none"
              style={[
                { position: 'absolute', width: size * 1.14, height: size * 1.14 },
                constellation,
              ]}
            >
              <Svg viewBox="0 0 220 220" width="100%" height="100%">
                <Shape animatedProps={shape} fill={p.dark ? '#1C4071' : '#C7DFFF'} />
              </Svg>
              <View style={{ position: 'absolute', left: 3, top: '19%' }}>
                <Star size={24} />
              </View>
              <View style={{ position: 'absolute', right: 4, bottom: '24%' }}>
                <Star size={15} color={p.accent} />
              </View>
            </Animated.View>
            <Mascot size={size} state={page.pose} greeting={!replay} />
          </View>
          <Animated.View style={[{ gap: 8, alignItems: 'center' }, enter]}>
            <Txt
              accessibilityRole="header"
              weight={700}
              size={width < 360 ? 26 : 30}
              style={{ textAlign: 'center' }}
            >
              {page.title}
            </Txt>
            <Txt
              size={16}
              color={p.muted}
              style={{ textAlign: 'center', lineHeight: 23, maxWidth: 380 }}
            >
              {page.caption}
            </Txt>
          </Animated.View>
          {step === 0 && (
            <View
              style={{ flexDirection: 'row', justifyContent: 'center', gap: 8, flexWrap: 'wrap' }}
            >
              {examples.map((item) => {
                const Subject = subjects[item.name];
                const active = item === example;
                return (
                  <Tap
                    key={item.name}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: active }}
                    accessibilityLabel={item.name}
                    onPress={() => choose(item)}
                    style={[
                      s.row,
                      s.center,
                      {
                        gap: 6,
                        minHeight: 48,
                        paddingHorizontal: width < 375 ? 10 : 14,
                        borderRadius: 26,
                        borderWidth: 1.5,
                        borderColor: active ? p.accent : p.edge,
                        backgroundColor: active ? p.tint : p.solid,
                      },
                    ]}
                  >
                    <Subject size={17} color={active ? p.accent : p.muted} />
                    <Txt size={14} weight={700} color={active ? p.accent : p.ink}>
                      {item.name}
                    </Txt>
                  </Tap>
                );
              })}
            </View>
          )}
          <Animated.View
            style={[
              {
                padding: 18,
                backgroundColor: p.solid,
                borderWidth: 1,
                borderColor: p.edge,
                boxShadow: p.dark ? shadow.dark : shadow.light,
                gap: 10,
              },
              card,
            ]}
          >
            <View style={s.row}>
              <Icon size={19} color={p.accent} />
              <Txt size={15} color={p.accent} weight={700} style={s.grow}>
                {page.label}
              </Txt>
              {step !== 0 && fontScale < 1.5 && (
                <Txt size={13} color={p.muted}>
                  Practice
                </Txt>
              )}
            </View>
            <Animated.View style={enter}>
              <Txt accessibilityLiveRegion="polite" size={19} weight={600}>
                {page.detail}
              </Txt>
            </Animated.View>
            {step === 3 && (
              <View style={{ borderTopColor: p.rule, borderTopWidth: 1 }}>
                <Tap
                  accessibilityState={{ expanded }}
                  accessibilityLabel={expanded ? 'Hide original' : 'View original'}
                  onPress={() => expand(!expanded)}
                  style={[s.row, { minHeight: 48 }]}
                >
                  <FileText color={p.accent} size={18} />
                  <Txt size={15} style={s.grow} color={p.accent} weight={700}>
                    {expanded ? 'Hide original' : 'View original'}
                  </Txt>
                  <ChevronDown
                    color={p.accent}
                    size={18}
                    style={{ transform: [{ rotate: expanded ? '180deg' : '0deg' }] }}
                  />
                </Tap>
                {expanded && (
                  <Txt accessibilityLiveRegion="polite" color={p.muted}>
                    {example.note}
                  </Txt>
                )}
              </View>
            )}
          </Animated.View>
        </ScrollView>
        <View style={{ paddingHorizontal: 24, paddingVertical: 8 }}>
          <Primary
            label={step === 3 && replay ? 'Done' : page.action}
            press={() => {
              if (step === 3) onDone();
              else go(stages[step + 1] ?? 3);
            }}
          />
        </View>
      </View>
    </View>
  );
}
