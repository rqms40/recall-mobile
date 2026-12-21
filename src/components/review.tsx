import { useRef } from 'react';
import { Alert, Modal, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { X } from 'lucide-react-native';
import { selectionAsync } from 'expo-haptics';
import { factTitle } from '../domain/facts';
import { applySuggestion, type Suggestion, type Decision } from '../domain/review';
import { useSession } from '../storage/context';
import { Circle, Glass, Primary, Tap, Txt, usePalette, s } from './glass';

export function Review({
  plan,
  chat,
  cancel,
  saved,
}: {
  plan: Suggestion;
  chat?: string;
  cancel: () => void;
  saved: () => void;
}) {
  const p = usePalette();
  const { commit } = useSession();
  const submitted = useRef(false);
  const duplicate = plan.kind === 'duplicate';
  const decide = (decision: Decision) => {
    if (submitted.current) return;
    submitted.current = true;
    let applied = false;
    const ok = commit((latest) => {
      const next = applySuggestion(latest, plan, decision, chat);
      applied = latest !== next;
      return next;
    });
    if (!ok) {
      submitted.current = false;
      return;
    }
    if (!applied) {
      cancel();
      Alert.alert('Memory changed', 'Check the current note before trying again.');
      return;
    }
    void selectionAsync().catch(() => {});
    saved();
  };
  return (
    <Modal
      animationType={p.animate ? 'slide' : 'none'}
      presentationStyle="pageSheet"
      onRequestClose={cancel}
    >
      <SafeAreaView style={[s.grow, { backgroundColor: p.base }]} accessibilityViewIsModal>
        <View style={[s.row, s.pad, { paddingVertical: 12 }]}>
          <Txt accessibilityRole="header" size={23} weight={700} style={s.grow}>
            {duplicate ? 'Already saved' : 'Update this memory?'}
          </Txt>
          <Circle icon={X} label="Close review" press={cancel} />
        </View>
        <ScrollView contentContainerStyle={s.body}>
          <Txt color={p.muted}>
            {duplicate
              ? 'This looks like a note you already have. You can keep it as it is or save a separate copy.'
              : 'Updating changes the note everywhere it appears. Keep both to remember the earlier details too.'}
          </Txt>
          <Glass style={{ padding: 18, gap: 10 }}>
            <Txt weight={700} size={14} color={p.muted}>
              Original · {new Date(plan.original.date).toLocaleDateString()}
            </Txt>
            <Txt>{plan.original.text}</Txt>
          </Glass>
          <Glass style={{ padding: 18, gap: 10, borderColor: p.accent }}>
            <Txt weight={700} size={14} color={p.accent}>
              New · {plan.chosen?.join(' + ') ?? (plan.fact ? factTitle(plan.fact) : plan.category)}
            </Txt>
            <Txt>{plan.text}</Txt>
          </Glass>
          {plan.fact && !duplicate && (
            <Txt size={14} color={p.muted}>
              Suggested detail · {plan.fact.value}
            </Txt>
          )}
          <View style={{ gap: 6, paddingTop: 4 }}>
            {!duplicate && <Primary label="Update memory" press={() => decide('replace')} />}
            <Tap onPress={() => decide('separate')} style={[s.center, { minHeight: 52 }]}>
              <Txt weight={700} color={p.accent}>
                {duplicate ? 'Save another copy' : 'Keep both'}
              </Txt>
            </Tap>
            <Tap style={[s.center, { minHeight: 48 }]} onPress={cancel}>
              <Txt weight={600}>Cancel</Txt>
            </Tap>
          </View>
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}
