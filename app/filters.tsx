import { useMemo, useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { Keyboard, ScrollView, View } from 'react-native';
import { RangePicker, useToday } from '../src/components/calendar';
import { useBrowse } from '../src/components/browse';
import { Sheet } from '../src/components/memories';
import {
  FilterGroup,
  Option,
  Options,
  SearchField,
  toggle,
} from '../src/components/filter-controls';
import { s, Primary, Tap, Txt, usePalette } from '../src/components/glass';
import { axes, type Axis } from '../src/domain/chronology';
import { categories } from '../src/domain/memory';
import {
  optionsFor,
  periods,
  periodRange,
  selectMemories,
  order,
  type Query,
} from '../src/domain/filters';
import { scopeOf, setScope } from '../src/domain/scope';
import { useSession } from '../src/storage/context';

const sorts: (keyof typeof order)[] = ['newest', 'oldest', 'edited', 'relevance'];
const axisChoices: Axis[] = ['saved', 'happened', 'edited'];
const heading = (text: string) => (
  <Txt size={16} weight={700} accessibilityRole="header">
    {text}
  </Txt>
);
export default function Filters() {
  const { from } = useLocalSearchParams<{ from?: string }>();
  const forChat = from === 'chat';
  const jump = from === 'jump';
  const { library, chat, commit } = useSession();
  const browse = useBrowse();
  const initial = forChat ? scopeOf(library, chat) : browse.query;
  const [q, set] = useState<Query>(() => (initial && !initial.blocked ? initial : {}));
  const [picker, expand] = useState(jump);
  const today = useToday();
  const p = usePalette();
  const base = useMemo(
    () =>
      library.memories.filter((m) => !q.status || q.status === (m.sample ? 'sample' : 'personal')),
    [library.memories, q.status],
  );
  const facets = useMemo(() => optionsFor(base), [base]);
  const count = useMemo(
    () =>
      selectMemories(library.memories, forChat ? { ...q, status: q.status ?? 'personal' } : q)
        .length,
    [q, forChat, library.memories],
  );
  const change = (part: Query) => set((prev) => ({ ...prev, ...part }));
  function close() {
    Keyboard.dismiss();
    if (router.canGoBack()) router.back();
    else router.replace(forChat ? '/' : '/memories');
  }
  function apply() {
    if (forChat) {
      if (!commit((data) => setScope(data, chat, { ...q, status: q.status ?? 'personal' }))) return;
    } else browse.set(q);
    close();
  }
  function chooseDate(range?: Query['range']) {
    expand(false);
    change({ range });
  }
  const range = q.range;
  const selected = range && range !== 'unknown' ? range : undefined;
  const label = (forChat ? 'Use ' : 'Show ') + count + (count === 1 ? ' memory' : ' memories');
  return (
    <Sheet
      title={forChat ? 'Chat filters' : jump ? 'Jump to date' : 'Filters'}
      close={close}
      scroll={false}
    >
      <ScrollView
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={[s.body, { gap: 21, paddingTop: 4 }]}
      >
        {initial?.blocked && (
          <Txt color={p.muted}>The selection changed. Choose new filters before continuing.</Txt>
        )}
        {!jump && <SearchField value={q.text ?? ''} set={(text) => change({ text })} />}
        <View style={{ gap: 10 }}>
          {heading('Group by')}
          <Options
            values={axisChoices}
            selected={q.axis ?? 'saved'}
            label={(v) => axes[v]}
            change={(axis) => change({ axis })}
          />
        </View>
        <View style={{ gap: 10 }}>
          {heading('Date range')}
          <View style={[s.row, { flexWrap: 'wrap', gap: 7 }]}>
            <Option label="Any date" active={!range && !picker} press={() => chooseDate()} />
            {periods.map((name) => {
              const span = periodRange(name, today);
              return (
                <Option
                  label={name}
                  key={name}
                  active={!picker && span.start === selected?.start && span.end === selected?.end}
                  press={() => chooseDate(span)}
                />
              );
            })}
            <Option
              label="Unknown date"
              active={!picker && range === 'unknown'}
              press={() => chooseDate('unknown')}
            />
            <Option
              label="Pick a date or range"
              active={
                picker ||
                (!!selected &&
                  !periods.some((name) => {
                    const span = periodRange(name, today);
                    return selected.start === span.start && selected.end === span.end;
                  }))
              }
              press={() => expand(!picker)}
            />
          </View>
          {picker && (
            <RangePicker value={selected} startAt={today} onChange={(range) => change({ range })} />
          )}
        </View>
        <View style={{ gap: 10 }}>
          {heading('Include')}
          <View style={[s.row, { flexWrap: 'wrap', gap: 7 }]}>
            {!forChat && (
              <Option
                label="All memories"
                active={!q.status}
                press={() => change({ status: undefined })}
              />
            )}
            <Option
              label="Personal"
              active={q.status === 'personal' || (forChat && !q.status)}
              press={() => change({ status: 'personal' })}
            />
            <Option
              label="Samples"
              active={q.status === 'sample'}
              press={() => change({ status: 'sample' })}
            />
          </View>
        </View>
        <View style={{ gap: 10 }}>
          {heading('Categories')}
          <Options
            values={categories}
            selected={q.categories}
            change={(value) => change({ categories: toggle(q.categories, value) })}
          />
        </View>
        <FilterGroup
          name="People"
          options={facets.people}
          selection={q.people}
          set={(people) => change({ people })}
        />
        <FilterGroup
          name="Places"
          options={facets.places}
          selection={q.places}
          set={(places) => change({ places })}
        />
        <FilterGroup
          name="Tags"
          options={facets.tags}
          selection={q.tags}
          set={(tags) => change({ tags })}
        />
        <View style={{ gap: 10 }}>
          {heading('Sort by')}
          <Options
            values={sorts}
            selected={q.sort ?? 'newest'}
            label={(v) => order[v]}
            change={(sort) => change({ sort })}
          />
        </View>
      </ScrollView>
      <View style={[s.row, s.pad, { paddingVertical: 10, borderTopWidth: 1, borderColor: p.rule }]}>
        <Tap
          accessibilityLabel="Reset filters"
          onPress={() => {
            set({});
            expand(false);
          }}
          style={[s.center, { minHeight: 50, paddingHorizontal: 7 }]}
        >
          <Txt size={16} color={p.accent} weight={700}>
            Reset
          </Txt>
        </Tap>
        <View style={s.grow}>
          <Primary press={apply} label={label} />
        </View>
      </View>
    </Sheet>
  );
}
