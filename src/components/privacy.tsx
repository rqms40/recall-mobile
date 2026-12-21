import { clearHistory } from '../domain/scope';
import type { Change } from '../storage/library';
import { LockControl } from './device-lock';
import Constants from 'expo-constants';
import { router } from 'expo-router';
import { activeMode, modes } from '../ai/mode';
import { useFeedback } from './feedback';
import {
  Alert,
  Platform,
  Pressable,
  ScrollView,
  Switch,
  View,
  useWindowDimensions,
} from 'react-native';
import {
  Cpu,
  AudioLines,
  CircleHelp,
  Compass,
  ShieldCheck,
  BookOpen,
  Bookmark,
  ChevronRight,
  LockKeyhole,
  MessageCircle,
  Trash2,
  Feather,
} from 'lucide-react-native';
import { Glass, Tap, Txt, usePalette, s } from './glass';
import { colors, radius } from './tokens';
import { Mascot } from './mascot';
import { sourceIds, type Library, type Preferences } from '../domain/memory';

const guides = [
  ['tour', 'Replay welcome tour', Compass],
  ['help', 'Help & tips', CircleHelp],
  ['privacy', 'Privacy policy', ShieldCheck],
  ['licenses', 'Open-source licenses', BookOpen],
] as const;

export function Privacy({
  data,
  commit,
  reset,
}: {
  data: Library;
  reset: () => void;
  commit: (d: Change) => boolean;
}) {
  const p = usePalette();
  const { toast, show } = useFeedback();
  const { fontScale, width } = useWindowDimensions();
  const stacked = width / fontScale < 276;
  const samples = data.memories.filter((m) => m.sample).map((m) => m.id);
  const prefs = data.preferences;
  const answerMode = modes[activeMode(prefs?.model, Platform.OS)];
  const setPrefs = (changes: Preferences) =>
    commit((state) => ({ ...state, preferences: { ...state.preferences, ...changes } }));
  const confirm = (title: string, detail: string, next: Library | null, label: string) =>
    Alert.alert(title, detail, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: label,
        style: 'destructive',
        onPress: () => {
          if (!next) reset();
          else if (commit(next))
            show(label === 'Remove' ? 'Samples removed' : 'Chat history cleared');
        },
      },
    ]);
  const line = [
    s.row,
    { minHeight: 58, paddingVertical: 10, borderBottomWidth: 1, borderColor: p.rule },
  ];
  return (
    <>
      <ScrollView style={s.grow} contentContainerStyle={s.body}>
        <View style={[s.row, { paddingVertical: 8 }]}>
          <Mascot size={stacked ? 68 : 84} />
          <View style={[s.grow, { gap: 5 }]}>
            <View style={[s.row, { gap: 6 }]}>
              <LockKeyhole size={17} color={p.accent} />
              <Txt weight={700} color={p.accent} style={{ flexShrink: 1 }}>
                On this device
              </Txt>
            </View>
            <Txt size={15} style={{ lineHeight: 22 }}>
              Your chats and memories are encrypted on this device. No account or cloud AI.
            </Txt>
          </View>
        </View>
        <Txt weight={700} size={15} color={p.muted}>
          Appearance
        </Txt>
        <Glass style={{ paddingHorizontal: 16, paddingTop: 14 }}>
          <View
            style={[
              s.row,
              { gap: 4, padding: 4, backgroundColor: p.tint, borderRadius: radius.control },
              stacked && { flexDirection: 'column', alignItems: 'stretch' },
            ]}
          >
            {(['auto', 'light', 'dark'] as const).map((mode) => {
              const selected = mode === (prefs?.appearance ?? 'auto');
              return (
                <Tap
                  key={mode}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: selected }}
                  onPress={() => setPrefs({ appearance: mode })}
                  style={[
                    s.center,
                    !stacked && s.grow,
                    {
                      minHeight: 48,
                      borderRadius: 11,
                      backgroundColor: selected ? (p.dark ? p.accent : p.solid) : 'transparent',
                    },
                  ]}
                >
                  <Txt
                    weight={700}
                    color={selected ? (p.dark ? colors.navy : p.accent) : p.muted}
                    size={14}
                  >
                    {mode === 'auto' ? 'System' : mode === 'light' ? 'Light' : 'Dark'}
                  </Txt>
                </Tap>
              );
            })}
          </View>
          <View style={[s.row, { minHeight: 66, paddingVertical: 8 }]}>
            <Pressable
              onPress={() => setPrefs({ animate: prefs?.animate === false })}
              accessible={false}
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
              style={[s.row, s.grow, { minHeight: 48 }]}
            >
              <Feather color={p.accent} size={21} />
              <Txt style={s.grow} weight={600}>
                Mascot animations
              </Txt>
            </Pressable>
            <Switch
              style={s.switch}
              accessibilityLabel="Mascot animations"
              trackColor={
                Platform.OS === 'android' ? p.switchTrack : { true: colors.royal, false: p.muted }
              }
              thumbColor="#FFFFFF"
              value={prefs?.animate !== false}
              onValueChange={(animate) => {
                setPrefs({ animate });
              }}
            />
          </View>
          {prefs?.animate !== false && !p.animate && (
            <Txt style={{ paddingBottom: 12 }} size={14} color={p.muted}>
              Reduced motion is on in system settings.
            </Txt>
          )}
        </Glass>
        <Txt weight={700} size={15} color={p.muted} accessibilityRole="header">
          Answers
        </Txt>
        <Glass>
          <Tap
            style={[s.row, { padding: 16 }]}
            onPress={() => router.push('/models')}
            accessibilityLabel="On-device AI"
            accessibilityValue={{ text: answerMode }}
          >
            <Cpu color={p.accent} size={22} />
            <View style={[s.grow, { gap: 5 }]}>
              <Txt weight={600}>On-device AI</Txt>
              <Txt size={14} weight={600} color={p.accent}>
                {answerMode}
              </Txt>
            </View>
            <ChevronRight color={p.muted} size={18} />
          </Tap>
          <Tap
            style={[s.row, { padding: 16, borderTopWidth: 1, borderColor: p.rule }]}
            onPress={() => router.push('/voice')}
            accessibilityLabel="Voice settings"
          >
            <AudioLines color={p.accent} size={22} />
            <View style={[s.grow, { gap: 5 }]}>
              <Txt weight={600}>Voice</Txt>
              <Txt size={14} color={p.muted}>
                Dictation and offline playback
              </Txt>
            </View>
            <ChevronRight color={p.muted} size={18} />
          </Tap>
        </Glass>
        <Txt weight={700} size={15} color={p.muted}>
          Privacy & data
        </Txt>
        <Glass style={{ paddingHorizontal: 16 }}>
          <LockControl enabled={!!prefs?.lock} change={(lock) => setPrefs({ lock })} />
          {samples.length > 0 && (
            <Tap
              style={line}
              onPress={() =>
                confirm(
                  'Remove samples?',
                  'Your own memories will stay.',
                  {
                    ...data,
                    memories: data.memories.filter((m) => !m.sample),
                    turns: data.turns.filter(
                      (t) => !sourceIds(t).some((id) => samples.includes(id)),
                    ),
                  },
                  'Remove',
                )
              }
            >
              <Bookmark size={20} color={p.accent} />
              <Txt weight={600} style={s.grow}>
                Remove sample memories
              </Txt>
              <ChevronRight size={17} color={p.muted} />
            </Tap>
          )}
          <Tap
            style={line}
            onPress={() =>
              confirm(
                'Clear chat history?',
                'Your saved memories will stay.',
                clearHistory(data),
                'Clear',
              )
            }
          >
            <MessageCircle size={20} color={p.accent} />
            <Txt weight={600} style={s.grow}>
              Clear chat history
            </Txt>
            <ChevronRight size={17} color={p.muted} />
          </Tap>
          <Tap
            style={[line, { borderBottomWidth: 0 }]}
            onPress={() =>
              confirm(
                'Delete all local data?',
                'All memories, chats and downloaded models will be deleted and preferences reset. This can’t be undone.',
                null,
                'Delete all',
              )
            }
          >
            <Trash2 size={20} color={p.danger} />
            <Txt style={s.grow} color={p.danger} weight={600}>
              Delete all data
            </Txt>
          </Tap>
        </Glass>
        <Txt weight={700} size={15} color={p.muted}>
          About Recall
        </Txt>
        <Glass style={{ paddingHorizontal: 16 }}>
          {guides.map(([topic, label, Icon], i) => (
            <Tap
              key={topic}
              style={[...line, i === guides.length - 1 && { borderBottomWidth: 0 }]}
              onPress={() =>
                topic === 'tour'
                  ? router.push('/tour')
                  : router.push({ pathname: '/guide', params: { topic } })
              }
            >
              <Icon size={20} color={p.accent} />
              <Txt style={s.grow} weight={600}>
                {label}
              </Txt>
              <ChevronRight size={17} color={p.muted} />
            </Tap>
          ))}
        </Glass>
        <Txt color={p.muted} size={13} style={{ textAlign: 'center' }}>
          Recall {Constants.expoConfig?.version}
          {Constants.expoConfig?.extra?.release === 'beta' ? ' · Beta' : ''}
        </Txt>
      </ScrollView>
      {toast}
    </>
  );
}
