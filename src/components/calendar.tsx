import { useMemo, useState, useEffect } from 'react';
import { AppState, View, useWindowDimensions } from 'react-native';
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
} from 'lucide-react-native';
import { addDays, monthCells, moveMonth, selectDay } from '../domain/calendar';
import {
  formatDay,
  formatRange,
  localDay,
  manualDate,
  type DayRange,
  type EventDate,
} from '../domain/dates';
import { Glass, s, Tap, Txt, usePalette } from './glass';
import { colors, radius } from './tokens';

// Refresh on resume (including a time zone change) and at the next local
// midnight. The interval between those midnights need not be 24 hours.
export function useToday() {
  const [today, setToday] = useState(() => localDay(Date.now()));
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    function refresh() {
      clearTimeout(timer);
      const now = Date.now();
      setToday(localDay(now));
      const next = new Date(now);
      next.setHours(24, 0, 0, 0);
      timer = setTimeout(refresh, Math.max(100, next.valueOf() - now));
    }
    refresh();
    const listener = AppState.addEventListener('change', (state) => {
      if (state === 'active') refresh();
    });
    return () => {
      listener.remove();
      clearTimeout(timer);
    };
  }, []);
  return today;
}

export function MonthGrid({
  month,
  change,
  selected,
  choose,
  count,
}: {
  month: string;
  change: (month: string) => void;
  selected?: DayRange;
  choose: (day: string) => void;
  count?: (day: string) => number;
}) {
  const p = usePalette();
  const { fontScale, width } = useWindowDimensions();
  const cells = useMemo(() => monthCells(month), [month]);
  const today = useToday();
  const title = new Date(month + 'T12:00:00Z').toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
  const step = (n: number) => {
    const Icon =
      n === 1 ? ChevronRight : n === -1 ? ChevronLeft : n < 0 ? ChevronsLeft : ChevronsRight;
    return (
      <Tap
        style={s.round}
        accessibilityLabel={
          (n > 0 ? 'Next ' : 'Previous ') + (Math.abs(n) === 12 ? 'year' : 'month')
        }
        onPress={() => change(moveMonth(month, n))}
      >
        <Icon size={21} color={p.accent} />
      </Tap>
    );
  };
  const big = width / Math.max(fontScale, 1) < 339;
  const titleNode = (
    <Txt
      accessibilityRole="header"
      weight={700}
      size={16}
      style={{ textAlign: 'center', flexShrink: 1 }}
    >
      {title}
    </Txt>
  );
  return (
    <View>
      {big && titleNode}
      <View style={[s.spread, { gap: 0 }]}>
        {step(-12)}
        {step(-1)}
        {big ? (
          <Tap onPress={() => change(today)} style={[s.center, { minHeight: 48 }]}>
            <Txt color={p.accent} size={14} weight={700}>
              Today
            </Txt>
          </Tap>
        ) : (
          titleNode
        )}
        {step(1)}
        {step(12)}
      </View>
      <View
        style={[s.row, { gap: 0, marginBottom: 4 }]}
        accessible={false}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((v, i) => (
          <Txt
            key={i}
            style={[s.grow, { textAlign: 'center' }]}
            weight={700}
            size={12}
            color={p.muted}
          >
            {v}
          </Txt>
        ))}
      </View>
      {Array.from({ length: cells.length / 7 }, (_, row) => (
        <View key={row} style={[s.row, { alignItems: 'stretch', gap: 0 }]}>
          {cells.slice(row * 7, row * 7 + 7).map((day, j) => {
            if (!day) return <View key={j} style={s.grow} />;
            const edge = day === selected?.start || day === selected?.end;
            const inside = !!selected && day >= selected.start && day <= selected.end;
            const n = count?.(day) ?? 0;
            const label =
              (day === today ? 'Today, ' : '') +
              formatDay(day, true) +
              (count ? ', ' + n + (n === 1 ? ' memory' : ' memories') : '');
            return (
              <Tap
                key={day}
                accessibilityLabel={label}
                accessibilityState={{ selected: inside }}
                onPress={() => choose(day)}
                style={[
                  s.center,
                  s.grow,
                  {
                    minHeight: 48,
                    borderRadius: edge ? radius.control : 0,
                    paddingVertical: 4,
                    gap: 3,
                    backgroundColor: edge ? colors.royal : inside ? p.tint : 'transparent',
                  },
                ]}
              >
                <Txt
                  maxFontSizeMultiplier={1.7}
                  color={edge ? 'white' : day === today ? p.accent : p.ink}
                  weight={day === today || edge || n ? 700 : 500}
                  size={15}
                  style={{ textDecorationLine: day === today ? 'underline' : 'none' }}
                >
                  {Number(day.slice(-2))}
                </Txt>
                {count && (
                  <View
                    style={{
                      height: 5,
                      width: 5,
                      borderRadius: 3,
                      backgroundColor: n ? (edge ? colors.gold : p.accent) : 'transparent',
                    }}
                  />
                )}
              </Tap>
            );
          })}
        </View>
      ))}
    </View>
  );
}

export function RangePicker({
  value,
  onChange,
  startAt,
}: {
  value?: DayRange;
  onChange: (next: DayRange) => void;
  startAt?: string;
}) {
  const p = usePalette();
  const [month, change] = useState(() => value?.start ?? startAt ?? localDay(Date.now()));
  const [edge, setEdge] = useState<'start' | 'end'>('start');
  function pick(day: string) {
    onChange(selectDay(day, value, edge));
    setEdge('start');
    change(day);
  }
  return (
    <View style={{ gap: 6 }}>
      <View style={[s.row, { flexWrap: 'wrap', gap: 6 }]}>
        {(['start', 'end'] as const).map((key) => {
          const active = edge === key;
          const date = value?.[key];
          return (
            <Tap
              key={key}
              accessibilityState={{ selected: active }}
              disabled={key === 'end' && !value}
              style={[
                s.grow,
                {
                  minHeight: 52,
                  paddingHorizontal: 10,
                  paddingVertical: 7,
                  borderRadius: 12,
                  backgroundColor: active ? p.tint : p.solid,
                },
              ]}
              onPress={() => {
                setEdge(key);
                if (date) change(date);
              }}
            >
              <Txt size={12} color={p.muted}>
                {key === 'start' ? 'First day' : 'Last day'}
              </Txt>
              <Txt size={14} weight={700} color={active ? p.accent : p.ink}>
                {date && (key === 'start' || value?.start !== date)
                  ? formatDay(date)
                  : key === 'start'
                    ? 'Choose a day'
                    : 'Optional'}
              </Txt>
            </Tap>
          );
        })}
      </View>
      <MonthGrid month={month} change={change} choose={pick} selected={value} />
      <View style={[s.row, { justifyContent: 'center' }]}>
        {['Yesterday', 'Today'].map((title, i) => (
          <Tap
            key={title}
            style={[s.center, { minHeight: 48, paddingHorizontal: 6 }]}
            onPress={() => pick(addDays(localDay(Date.now()), i - 1))}
          >
            <Txt weight={700} size={14} color={p.accent}>
              {title}
            </Txt>
          </Tap>
        ))}
      </View>
    </View>
  );
}

export function EventControl({
  value,
  change,
  automatic,
}: {
  value?: EventDate | null;
  change: (v: EventDate | null | undefined) => void;
  automatic?: EventDate;
}) {
  const [open, toggle] = useState(false);
  const p = usePalette();
  const current = value === undefined ? automatic : value;
  const label = current ? (current.approximate ? 'Around ' : '') + formatRange(current) : 'Unknown';
  return (
    <Glass r={radius.control} style={{ paddingHorizontal: 14 }}>
      <Tap
        accessibilityLabel={'Date happened, ' + label}
        accessibilityState={{ expanded: open }}
        onPress={() => toggle(!open)}
        style={[s.row, { paddingVertical: 12, minHeight: 54 }]}
      >
        <CalendarDays size={21} color={p.accent} />
        <View style={[s.grow, { gap: 3 }]}>
          <Txt size={13} color={p.muted} weight={600}>
            Date happened
          </Txt>
          <Txt size={15} weight={700}>
            {label}
          </Txt>
          {current?.phrase && (
            <Txt size={13} color={p.muted}>
              From “{current.phrase}”
            </Txt>
          )}
          {current?.basis === 'manual' && (
            <Txt size={13} color={p.muted}>
              Set by you
            </Txt>
          )}
        </View>
        <Txt size={14} color={p.accent} weight={700}>
          {open ? 'Done' : current ? 'Edit' : 'Set'}
        </Txt>
      </Tap>
      {open && (
        <View>
          <RangePicker
            value={current ?? undefined}
            onChange={(range) => change(manualDate(range.start, range.end))}
          />
          <View style={[s.row, { gap: 12, justifyContent: 'center', flexWrap: 'wrap' }]}>
            {current && (
              <Tap
                style={[s.center, { minHeight: 48 }]}
                onPress={() => {
                  change(null);
                  toggle(false);
                }}
              >
                <Txt size={14} color={p.danger} weight={600}>
                  Clear event date
                </Txt>
              </Tap>
            )}
            {automatic && value !== undefined && (
              <Tap
                style={[s.center, { minHeight: 48 }]}
                onPress={() => {
                  change(undefined);
                  toggle(false);
                }}
              >
                <Txt size={14} color={p.accent} weight={600}>
                  Use note wording
                </Txt>
              </Tap>
            )}
          </View>
        </View>
      )}
    </Glass>
  );
}
