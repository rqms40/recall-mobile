import { useState } from 'react';
import { ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { CarFront, Heart, KeyRound, ArrowUpRight } from 'lucide-react-native';
import { usePalette, s, Glass, Tap, Txt } from './glass';
import { type Pose } from '../domain/companion';
import { type Memory } from '../domain/memory';
import { colors } from './tokens';
import { Mascot, Star } from './mascot';
import { welcomeLayout } from './welcome-layout';
const ideas = [
  [
    'parking',
    'Where did I park?',
    'Remember where I parked',
    'I parked ',
    CarFront,
    '#2455D6',
    '#E3EEFF',
  ],
  [
    'maya',
    'What does Maya like?',
    'Save a favorite',
    'My friend loves ',
    Heart,
    '#B84161',
    '#FFE6EB',
  ],
  [
    'keys',
    'Where are my spare keys?',
    'Find something I put away',
    'Where is my ',
    KeyRound,
    '#996007',
    '#FFF1CB',
  ],
] as const;
export function Welcome({
  memories,
  submitText,
  compose,
  typing,
  pose,
}: {
  memories: Memory[];
  submitText: (text: string, action: 'ask' | 'save') => boolean;
  typing: boolean;
  compose: (text: string) => void;
  pose: Pose;
}) {
  const p = usePalette();
  const [available, setAvailable] = useState(0);
  const { short, compact, horizontal, caption, size, padding } = welcomeLayout(
    useWindowDimensions(),
    typing,
    available,
  );
  const samples = ideas.filter(([id]) => memories.some((m) => m.sample && m.id === id));
  return (
    <ScrollView
      style={s.grow}
      contentContainerStyle={[s.pad, { flexGrow: 1 }]}
      onLayout={({ nativeEvent }) => setAvailable(Math.floor(nativeEvent.layout.height))}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      showsVerticalScrollIndicator={false}
    >
      <View
        style={[
          s.grow,
          {
            justifyContent: 'space-evenly',
            paddingVertical: padding,
            gap: short ? 12 : compact ? 18 : 26,
          },
        ]}
      >
        {size > 0 && (
          <View style={[s.center, horizontal && s.row]}>
            <View
              style={[
                s.center,
                { width: size * (horizontal ? 1.28 : 1.4), marginBottom: short || typing ? 0 : 16 },
              ]}
            >
              <View
                style={{
                  position: 'absolute',
                  bottom: 2,
                  width: size * 0.5,
                  height: 5,
                  backgroundColor: '#2D63A718',
                  borderRadius: 99,
                  boxShadow: '0 2px 10px 4px #2860AA26',
                }}
              />
              <View style={{ position: 'absolute', top: '18%', left: '5%' }}>
                <Star size={23} />
              </View>
              <View style={{ position: 'absolute', top: '6%', left: '17%' }}>
                <Star size={10} color={colors.feather} />
              </View>
              <View style={{ position: 'absolute', top: '38%', right: '5%' }}>
                <Star size={17} color={colors.feather} />
              </View>
              <View style={{ position: 'absolute', top: '28%', right: '1%' }}>
                <Star size={9} />
              </View>
              <Mascot size={size} state={pose} greeting />
            </View>
            {caption && (
              <View style={[{ gap: 6 }, horizontal ? s.grow : s.center]}>
                <Txt
                  weight={700}
                  size={horizontal ? 26 : compact ? 30 : 35}
                  accessibilityRole="header"
                  style={{ letterSpacing: -1.4, textAlign: horizontal ? 'left' : 'center' }}
                >
                  Hey there!
                </Txt>
                <Txt
                  size={horizontal ? 15 : 17}
                  color={p.muted}
                  style={{ textAlign: horizontal ? 'left' : 'center' }}
                >
                  What should I remember for you?
                </Txt>
              </View>
            )}
          </View>
        )}
        {!typing && (
          <View style={{ gap: 10 }}>
            <Txt weight={700} size={13} color={p.muted} style={{ marginLeft: 4 }}>
              {samples.length ? 'Try a sample question' : 'Start with an idea'}
            </Txt>
            <Glass>
              <View style={{ paddingHorizontal: 14 }}>
                {(samples.length ? samples : ideas).map(
                  ([id, question, label, draft, Icon, color, bg], i) => (
                    <Tap
                      key={id}
                      onPress={() =>
                        samples.length ? submitText(question, 'ask') : compose(draft)
                      }
                      style={[
                        s.row,
                        {
                          borderTopColor: p.rule,
                          borderTopWidth: i ? StyleSheet.hairlineWidth : 0,
                          paddingVertical: short ? 6 : compact ? 9 : 12,
                          minHeight: short ? 48 : compact ? 52 : 61,
                        },
                      ]}
                    >
                      <View
                        style={[
                          s.center,
                          { backgroundColor: bg, width: 36, height: 36, borderRadius: 12 },
                        ]}
                      >
                        <Icon color={color} size={20} strokeWidth={2.2} />
                      </View>
                      <Txt style={s.grow} weight={600} size={16}>
                        {samples.length ? question : label}
                      </Txt>
                      <ArrowUpRight size={18} color={p.muted} />
                    </Tap>
                  ),
                )}
              </View>
            </Glass>
          </View>
        )}
      </View>
    </ScrollView>
  );
}
