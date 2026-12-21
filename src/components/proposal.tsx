import { ScrollView, View } from 'react-native';
import { formatRange, formatStamp } from '../domain/dates';
import type { Proposal } from '../domain/conversation';
import { s, Glass, Tap, Txt, Primary, usePalette } from './glass';
import { Mascot } from './mascot';
import { radius } from './tokens';

const choices = {
  append: ['Add this detail to your memory?', 'Add to memory'],
  replace: ['Update this memory?', 'Update memory'],
  date: ['Correct the event date?', 'Set date'],
  remove: ['Delete this memory?', 'Delete memory'],
} as const;

export function ProposalView({
  plan,
  answer,
}: {
  plan: Proposal;
  answer: (response: string) => void;
}) {
  const p = usePalette();
  const [question, accept] = choices[plan.action];
  const original = plan.original;
  const date = original.event
    ? formatRange(original.event)
    : original.created
      ? 'Saved ' + formatStamp(original.created)
      : 'Original date unknown';
  return (
    <ScrollView
      style={s.grow}
      contentContainerStyle={[s.body, { paddingTop: 12 }]}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
    >
      <View style={s.row}>
        <Mascot size={60} state="listening" />
        <Txt
          style={s.grow}
          weight={700}
          size={19}
          accessibilityRole="header"
          accessibilityLiveRegion="polite"
        >
          {question}
        </Txt>
      </View>
      <Glass style={{ padding: 16, gap: 8 }}>
        <Txt size={13} color={p.muted} weight={700}>
          Original · {date}
        </Txt>
        <Txt style={{ lineHeight: 24 }}>{original.text}</Txt>
      </Glass>
      {plan.action === 'remove' ? (
        <Txt color={p.muted}>
          This will delete the original and its linked chat entries. You can undo this briefly.
        </Txt>
      ) : (
        <Glass style={{ padding: 16, gap: 8, borderColor: p.accent }}>
          <Txt size={13} color={p.accent} weight={700}>
            {plan.action === 'date'
              ? 'New event date'
              : plan.action === 'append'
                ? 'Add to the end'
                : 'Replace with'}
          </Txt>
          <Txt style={{ lineHeight: 24 }}>
            {plan.action === 'date' && plan.event ? formatRange(plan.event) : plan.text}
          </Txt>
          {plan.event && plan.action === 'replace' && (
            <Txt size={14} color={p.muted}>
              Happened {formatRange(plan.event)}
            </Txt>
          )}
        </Glass>
      )}
      {plan.action === 'append' && (
        <Txt color={p.muted} size={14}>
          You can also reply “Yes, and…” to include another detail.
        </Txt>
      )}
      {plan.action === 'remove' ? (
        <Tap
          onPress={() => answer(accept)}
          style={[
            s.center,
            { backgroundColor: p.danger, minHeight: 54, padding: 12, borderRadius: radius.control },
          ]}
        >
          <Txt weight={700} color={p.base}>
            {accept}
          </Txt>
        </Tap>
      ) : (
        <Primary label={accept} press={() => answer(accept)} />
      )}
      {(plan.action === 'append' || plan.action === 'replace') && (
        <Tap style={[s.center, { minHeight: 48 }]} onPress={() => answer('Save separately')}>
          <Txt weight={700} color={p.accent}>
            Save separately
          </Txt>
        </Tap>
      )}
      <Tap style={[s.center, { minHeight: 48 }]} onPress={() => answer('Cancel')}>
        <Txt weight={600}>Cancel</Txt>
      </Tap>
    </ScrollView>
  );
}
