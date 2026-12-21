import { ScrollView, View } from 'react-native';
import { SlidersHorizontal, X } from 'lucide-react-native';
import { useMemo } from 'react';
import { useSession } from '../storage/context';
import { selectMemories, scopeLabel, type Query } from '../domain/filters';
import { setScope } from '../domain/scope';
import { usePalette, s, Tap, Txt } from './glass';
import { editFilters } from './browse';
import { radius } from './tokens';
import { Mascot } from './mascot';
import type { Pose } from '../domain/companion';

export function ScopeBar({
  query,
  stop,
  compact = false,
}: {
  query: Query;
  stop: () => void;
  compact?: boolean;
}) {
  const p = usePalette();
  const { library, chat, commit } = useSession();
  const count = useMemo(
    () => selectMemories(library.memories, { ...query, status: query.status ?? 'personal' }).length,
    [library.memories, query],
  );
  const prefix = count + (count === 1 ? ' memory' : ' memories') + ' · ';
  const description = prefix + scopeLabel(query);
  const visibleLabel =
    compact && query.status === 'personal' && query.text?.trim()
      ? prefix + scopeLabel({ ...query, status: undefined })
      : description;
  return (
    <View
      style={[
        s.row,
        {
          gap: 4,
          marginHorizontal: 18,
          marginBottom: compact ? 0 : 6,
          borderRadius: radius.control,
          backgroundColor: p.tint,
        },
      ]}
    >
      <Tap
        style={[
          s.grow,
          s.row,
          { paddingLeft: 12, paddingVertical: compact ? 2 : 10, minHeight: 48, gap: 8 },
        ]}
        onPress={() => {
          stop();
          editFilters('chat');
        }}
        accessibilityLabel={'Edit chat filters, ' + description}
      >
        <SlidersHorizontal color={p.accent} size={18} />
        <Txt size={14} weight={700} color={p.accent} style={s.grow} numberOfLines={compact ? 1 : 2}>
          {visibleLabel}
        </Txt>
      </Tap>
      <Tap
        accessibilityLabel="Clear chat filters"
        style={s.round}
        onPress={() => {
          stop();
          commit((data) => setScope(data, chat, undefined));
        }}
      >
        <X color={p.accent} size={18} />
      </Tap>
    </View>
  );
}
export function ScopedWelcome({
  query,
  pose,
  compose,
}: {
  query: Query;
  pose: Pose;
  compose: (q: string) => void;
}) {
  const p = usePalette();
  const sample = query.status === 'sample';
  return (
    <ScrollView
      style={s.grow}
      contentContainerStyle={[s.center, s.body, { flexGrow: 1, paddingVertical: 12 }]}
      keyboardShouldPersistTaps="handled"
    >
      <Mascot size={118} state={pose} />
      <Txt size={22} weight={700} style={{ textAlign: 'center' }}>
        {query.blocked
          ? 'This selection changed'
          : sample
            ? 'Explore the samples'
            : 'Ask about this selection'}
      </Txt>
      <Txt color={p.muted} style={{ textAlign: 'center' }}>
        {query.blocked
          ? 'Review the filters above or clear them to search again.'
          : sample
            ? 'These are examples. Your own notes stay separate.'
            : 'I’ll only look in the memories that match your filters.'}
      </Txt>
      {!query.blocked && (
        <Tap
          style={[
            s.center,
            { minHeight: 48, borderRadius: 14, backgroundColor: p.panel, padding: 14 },
          ]}
          onPress={() =>
            compose(query.people?.length ? 'What did we do together?' : 'What do you remember?')
          }
        >
          <Txt size={15} weight={700} color={p.accent}>
            {query.people?.length ? 'What did we do together?' : 'What do you remember?'}
          </Txt>
        </Tap>
      )}
    </ScrollView>
  );
}
