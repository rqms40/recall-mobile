import { memo, useMemo, useState, useDeferredValue } from 'react';
import { Keyboard, SectionList, View, useWindowDimensions } from 'react-native';
import { router } from 'expo-router';
import {
  CalendarDays,
  ChevronDown,
  ChevronRight,
  MessageCircle,
  SlidersHorizontal,
  X,
} from 'lucide-react-native';
import { axes, datesFor, type Axis } from '../domain/chronology';
import { formatDay, formatRange, localDay } from '../domain/dates';
import {
  activeFilters,
  countDays,
  sectionsFor,
  selectMemories,
  views,
  withoutFilter,
  type Query,
  type Group,
} from '../domain/filters';
import { categoriesOf, nextId, type Memory, type Library } from '../domain/memory';
import { setScope } from '../domain/scope';
import { useSession } from '../storage/context';
import { editFilters, useBrowse } from './browse';
import { MonthGrid, useToday } from './calendar';
import { SearchField } from './filter-controls';
import { Circle, Glass, s, Tap, Txt, usePalette } from './glass';
import { Mascot } from './mascot';
import { CategoryIcon, confirmDelete } from './memories';
import { colors, radius } from './tokens';

const NoteRow = memo(function NoteRow({
  note: m,
  open,
  erase,
  axis,
}: {
  note: Memory;
  open: (m: Memory) => void;
  erase: (id: string) => void;
  axis: Axis;
}) {
  const p = usePalette();
  const saved = m.sample
    ? 'Sample memory'
    : (m.created ? 'Saved ' : 'Last known save ') +
      formatDay(m.created?.day ?? localDay(m.created?.at ?? m.date));
  const happened = m.event
    ? 'Happened ' + (m.event.approximate ? 'around ' : '') + formatRange(m.event)
    : undefined;
  return (
    <Glass r={radius.card} style={{ marginBottom: 11 }}>
      <Tap
        onPress={() => open(m)}
        onLongPress={() => confirmDelete(() => erase(m.id))}
        accessibilityHint="Opens the original. Hold for deletion options."
        accessibilityLabel={
          categoriesOf(m).join(' + ') +
          ', ' +
          saved +
          ', ' +
          (happened ? happened + ', ' : '') +
          m.text
        }
        style={{ paddingHorizontal: 16, paddingVertical: 15, gap: 10 }}
      >
        <View style={s.row}>
          <CategoryIcon category={m.category} />
          <View style={[s.grow, { gap: 1 }]}>
            <Txt size={14} weight={700} color={m.sample ? p.goldInk : p.ink}>
              {categoriesOf(m).join(' + ')}
              {m.sample ? ' · Sample' : ''}
            </Txt>
            {!m.sample && (
              <Txt weight={600} size={13} color={p.muted}>
                {saved}
              </Txt>
            )}
          </View>
          <ChevronRight color={p.muted} size={18} />
        </View>
        <Txt numberOfLines={5} size={16} style={{ lineHeight: 24 }}>
          {m.text}
        </Txt>
        {!m.sample && (happened || axis === 'happened') && (
          <View style={[s.row, { gap: 6 }]}>
            <CalendarDays color={p.accent} size={16} />
            <Txt size={13} weight={700} color={p.accent} style={s.grow}>
              {happened ?? 'Event date unknown'}
            </Txt>
          </View>
        )}
        {!m.sample && axis === 'edited' && (
          <Txt size={13} weight={600} color={p.muted}>
            {m.edited
              ? 'Last edited ' + formatDay(m.edited.day ?? localDay(m.edited.at))
              : 'No edit date'}
          </Txt>
        )}
      </Tap>
    </Glass>
  );
});
function Calendar({ base, today }: { base: Memory[]; today: string }) {
  const { query, set } = useBrowse();
  const axis = query.axis ?? 'saved';
  const selected = query.range === 'unknown' ? undefined : query.range;
  const [month, change] = useState(selected?.start ?? today);
  const count = useMemo(() => countDays(base, axis, month), [base, axis, month]);
  const unknown = useMemo(() => base.filter((m) => !datesFor(m, axis)).length, [base, axis]);
  const p = usePalette();
  return (
    <Glass style={{ paddingHorizontal: 7, paddingTop: 8, paddingBottom: 4 }}>
      <MonthGrid
        month={month}
        selected={selected}
        change={change}
        count={(day) => count.get(day) ?? 0}
        choose={(day) =>
          set({
            ...query,
            range:
              selected?.start === day && selected.end === day
                ? undefined
                : { start: day, end: day },
          })
        }
      />
      <View
        style={[
          s.spread,
          {
            borderTopWidth: 1,
            borderColor: p.rule,
            marginTop: 5,
            paddingHorizontal: 7,
            flexWrap: 'wrap',
          },
        ]}
      >
        <Tap
          style={[s.center, { minHeight: 48, paddingHorizontal: 5 }]}
          onPress={() => {
            change(today);
            set({ ...query, range: { start: today, end: today } });
          }}
        >
          <Txt weight={700} size={14} color={p.accent}>
            Today
          </Txt>
        </Tap>
        <Tap
          accessibilityState={{ selected: query.range === 'unknown' }}
          onPress={() =>
            set({ ...query, range: query.range === 'unknown' ? undefined : 'unknown' })
          }
          style={[s.center, { minHeight: 48, paddingHorizontal: 5 }]}
        >
          <Txt weight={700} size={14} color={p.accent}>
            Unknown date · {unknown}
          </Txt>
        </Tap>
      </View>
    </Glass>
  );
}
function ViewPicker() {
  const p = usePalette();
  const { view, show } = useBrowse();
  const { fontScale, width } = useWindowDimensions();
  const vertical = width / fontScale < 260;
  return (
    <View
      style={{
        flexDirection: vertical ? 'column' : 'row',
        padding: 4,
        gap: 4,
        backgroundColor: p.tint,
        borderRadius: radius.control,
      }}
    >
      {views.map((name) => (
        <Tap
          key={name}
          accessibilityState={{ selected: name === view }}
          onPress={() => show(name)}
          style={[
            s.center,
            !vertical && { flex: name === 'All' ? 0.75 : 1.1 },
            {
              minHeight: 48,
              borderRadius: 11,
              paddingVertical: 6,
              paddingHorizontal: 3,
              backgroundColor: name === view ? p.solid : 'transparent',
            },
          ]}
        >
          <Txt color={name === view ? p.accent : p.muted} weight={700} size={14}>
            {name}
          </Txt>
        </Tap>
      ))}
    </View>
  );
}
function Chips({ query }: { query: Query }) {
  const { set } = useBrowse();
  const p = usePalette();
  const chips = activeFilters(query).filter((c) => c.key !== 'text' && c.key !== 'axis');
  if (!chips.length && !query.text?.trim() && (!query.axis || query.axis === 'saved')) return null;
  return (
    <View style={[s.row, { gap: 7, flexWrap: 'wrap' }]}>
      {chips.map((chip) => (
        <Tap
          key={chip.key + '-' + chip.label}
          accessibilityLabel={'Remove ' + chip.label}
          onPress={() => set(withoutFilter(query, chip))}
          style={[
            s.row,
            {
              gap: 6,
              maxWidth: '100%',
              paddingHorizontal: 12,
              minHeight: 48,
              paddingVertical: 6,
              borderRadius: 13,
              backgroundColor: p.tint,
            },
          ]}
        >
          <Txt size={13} weight={700} color={p.accent} style={{ flexShrink: 1 }}>
            {chip.label}
          </Txt>
          <X size={15} color={p.accent} />
        </Tap>
      ))}
      <Tap onPress={() => set({})} style={[s.center, { minHeight: 48, paddingHorizontal: 8 }]}>
        <Txt color={p.accent} weight={700} size={14}>
          Reset filters
        </Txt>
      </Tap>
    </View>
  );
}
export function Archive({
  data,
  open,
  create,
  erase,
}: {
  data: Library;
  open: (m: Memory) => void;
  create: () => void;
  erase: (id: string) => void;
}) {
  const { view, query, set, position } = useBrowse();
  const { commit, chat } = useSession();
  const today = useToday();
  const p = usePalette();
  const deferred = useDeferredValue(query.text);
  const current = useMemo(() => ({ ...query, text: deferred }), [query, deferred]);
  const base = useMemo(
    () =>
      view === 'Calendar' ? selectMemories(data.memories, { ...current, range: undefined }) : [],
    [data.memories, current, view],
  );
  const matches = useMemo(() => selectMemories(data.memories, current), [data.memories, current]);
  const groups = useMemo(
    () => sectionsFor(matches, current, view, today),
    [matches, current, view, today],
  );
  const hasNotes = data.memories.length > 0;
  function ask() {
    Keyboard.dismiss();
    const id = nextId(Date.now(), [{ id: chat }, ...data.turns.map((t) => ({ id: t.chat }))]);
    const status =
      query.status ?? (matches.length && matches.every((m) => m.sample) ? 'sample' : 'personal');
    if (commit((latest) => setScope(latest, id, { ...query, status }))) router.navigate('/');
  }
  const axis = query.axis ?? 'saved';
  return (
    <SectionList<Memory, Group>
      key={position}
      style={s.grow}
      sections={groups}
      stickySectionHeadersEnabled={false}
      initialNumToRender={8}
      maxToRenderPerBatch={6}
      windowSize={7}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      showsVerticalScrollIndicator={false}
      keyExtractor={(m) => m.id}
      contentContainerStyle={[s.pad, { paddingBottom: 24 }]}
      ListHeaderComponent={
        <View style={{ paddingTop: 5, gap: 10 }}>
          <View style={[s.row, { gap: 10 }]}>
            <View style={s.grow}>
              <SearchField value={query.text ?? ''} set={(text) => set({ ...query, text })} />
            </View>
            <Circle icon={SlidersHorizontal} label="Filters" press={() => editFilters()} />
          </View>
          <ViewPicker />
          <View style={[s.spread, { gap: 6, flexWrap: 'wrap' }]}>
            <Tap
              style={[s.row, { gap: 5, minHeight: 48, paddingHorizontal: 3 }]}
              onPress={() => editFilters()}
              accessibilityLabel={axes[axis] + ', change date field'}
            >
              <Txt size={14} weight={700} color={p.accent}>
                {axes[axis]}
              </Txt>
              <ChevronDown color={p.accent} size={17} />
            </Tap>
            <Tap
              onPress={() => editFilters('jump')}
              style={[s.row, { gap: 6, minHeight: 48, paddingHorizontal: 3 }]}
            >
              <CalendarDays size={17} color={p.accent} />
              <Txt color={p.accent} weight={700} size={14}>
                Jump to date
              </Txt>
            </Tap>
          </View>
          <Chips query={query} />
          {view === 'Calendar' && <Calendar base={base} today={today} />}
          {hasNotes && (
            <Tap
              onPress={ask}
              accessibilityLabel="Ask about these memories"
              accessibilityHint="Starts a new chat using these filters."
              style={[
                s.row,
                s.center,
                {
                  backgroundColor: colors.royal,
                  borderRadius: radius.control,
                  minHeight: 49,
                  paddingHorizontal: 12,
                  paddingVertical: 11,
                  gap: 9,
                },
              ]}
            >
              <MessageCircle size={19} color="white" />
              <Txt
                size={15}
                color="white"
                weight={700}
                style={{ textAlign: 'center', flexShrink: 1 }}
              >
                Ask about these memories
              </Txt>
            </Tap>
          )}
        </View>
      }
      renderSectionHeader={({ section }) => (
        <View style={[s.spread, { marginTop: 19, marginBottom: 11 }]}>
          <Txt style={s.grow} accessibilityRole="header" weight={700} size={15} color={p.muted}>
            {section.title} · {section.data.length}
          </Txt>
        </View>
      )}
      renderItem={({ item }) => <NoteRow note={item} open={open} erase={erase} axis={axis} />}
      ListEmptyComponent={
        <View style={[s.center, { paddingVertical: 30, gap: 11 }]}>
          <Mascot size={96} state={hasNotes ? 'unsure' : 'idle'} />
          <Txt weight={700} size={21}>
            {hasNotes ? 'No matches here' : 'No memories yet'}
          </Txt>
          <Txt color={p.muted} style={{ textAlign: 'center' }}>
            {hasNotes
              ? 'Try a different date or remove a filter.'
              : 'Save something you’d like to find again.'}
          </Txt>
          <Tap
            onPress={hasNotes ? () => set({}) : create}
            style={[s.center, { padding: 12, minHeight: 48 }]}
          >
            <Txt color={p.accent} weight={700}>
              {hasNotes ? 'Show all memories' : 'Add a memory'}
            </Txt>
          </Tap>
        </View>
      }
    />
  );
}
