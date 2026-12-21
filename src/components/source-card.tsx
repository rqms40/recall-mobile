import { memo, useState } from 'react';
import { View } from 'react-native';
import {
  ArrowUpRight,
  Bookmark,
  CalendarDays,
  ChevronDown,
  ChevronUp,
  Copy,
} from 'lucide-react-native';
import { formatDay, formatRange, localDay } from '../domain/dates';
import { sourceDates } from '../ai/chat-view';
import { categoriesOf, type Memory, type Turn } from '../domain/memory';
import { useBrowse } from './browse';
import { s, Tap, Txt, usePalette } from './glass';
import { radius } from './tokens';

export function DayDivider({ day }: { day: string }) {
  const p = usePalette();
  const { jump } = useBrowse();
  const line = { flex: 1, height: 1, backgroundColor: p.rule };
  return (
    <View style={[s.row, { gap: 10 }]}>
      <View style={line} />
      <Tap
        accessibilityLabel={'View memories saved on ' + formatDay(day, true)}
        accessibilityHint="Opens that day in the calendar."
        onPress={() => jump('saved', { start: day, end: day })}
        style={[s.row, { minHeight: 48, gap: 6, flexShrink: 1, paddingHorizontal: 6 }]}
      >
        <CalendarDays color={p.muted} size={15} />
        <Txt size={13} weight={600} color={p.muted} style={{ flexShrink: 1 }}>
          {formatDay(day, true)}
        </Txt>
      </Tap>
      <View style={line} />
    </View>
  );
}

type SourceProps = {
  note: Memory;
  open: (note: Memory) => void;
  copy: (text: string) => void;
  highlight?: Turn['answer'];
};

export const SourceCard = memo(function SourceCard({ note, open, copy, highlight }: SourceProps) {
  const p = usePalette();
  const { jump } = useBrowse();
  const [expanded, toggle] = useState(false);
  const date = note.sample
    ? 'Sample memory'
    : note.event
      ? 'Happened ' + (note.event.approximate ? 'around ' : '') + formatRange(note.event)
      : note.created
        ? 'Saved ' + formatDay(note.created.day ?? localDay(note.created.at))
        : 'Original save date unknown';
  const Arrow = expanded ? ChevronUp : ChevronDown;
  return (
    <View
      style={{
        borderColor: p.edge,
        borderWidth: 1,
        borderRadius: radius.control,
        backgroundColor: p.opaque ? p.solid : p.panel,
      }}
    >
      <View style={[s.row, { gap: 0 }]}>
        <Tap
          style={{ paddingLeft: 13, paddingVertical: 11, gap: 5, flex: 1 }}
          onPress={() => open(note)}
          accessibilityLabel={'View memory, ' + note.text}
          accessibilityHint={
            date + ', ' + categoriesOf(note).join(' + ') + '. Opens the original in the editor.'
          }
        >
          <View style={[s.row, { gap: 6 }]}>
            <Bookmark color={p.accent} size={15} strokeWidth={2.2} />
            <Txt style={{ flexShrink: 1 }} weight={700} size={13} color={p.accent}>
              {date}
            </Txt>
            <ArrowUpRight color={p.accent} size={14} />
          </View>
          <Txt size={15} style={{ lineHeight: 22 }} numberOfLines={expanded ? undefined : 2}>
            {highlight ? (
              <>
                {note.text.slice(0, highlight.start)}
                <Txt
                  weight={600}
                  size={15}
                  style={{ lineHeight: 22, backgroundColor: p.highlight }}
                >
                  {note.text.slice(highlight.start, highlight.end)}
                </Txt>
                {note.text.slice(highlight.end)}
              </>
            ) : (
              note.text
            )}
          </Txt>
        </Tap>
        <Tap
          style={[s.center, { minHeight: 48, width: 48, alignSelf: 'stretch' }]}
          accessibilityLabel={
            (expanded ? 'Hide' : 'Show') + ' source details, ' + note.text.slice(0, 72)
          }
          accessibilityState={{ expanded }}
          onPress={() => toggle((v) => !v)}
        >
          <Arrow color={p.muted} size={19} />
        </Tap>
      </View>
      {expanded && (
        <View
          style={{ borderTopWidth: 1, borderColor: p.rule, marginHorizontal: 13, paddingTop: 10 }}
        >
          <Txt size={13} weight={600} color={p.muted}>
            {categoriesOf(note).join(' + ')}
            {note.sample ? ' · Sample memory' : !note.event ? ' · Event date unknown' : ''}
          </Txt>
          {sourceDates(note).map(({ axis, range, label }) => (
            <Tap
              key={axis}
              style={[s.row, { minHeight: 48, gap: 8, paddingVertical: 5 }]}
              accessibilityLabel={label + ', open calendar'}
              onPress={() => jump(axis, range)}
            >
              <CalendarDays color={p.accent} size={16} />
              <Txt size={14} weight={600} color={p.accent} style={s.grow}>
                {label}
              </Txt>
            </Tap>
          ))}
          <Tap
            onPress={() => copy(note.text)}
            accessibilityLabel="Copy source text"
            style={[s.row, { minHeight: 48, gap: 8 }]}
          >
            <Copy size={16} color={p.muted} />
            <Txt weight={600} size={14} color={p.muted} style={s.grow}>
              Copy original
            </Txt>
          </Tap>
        </View>
      )}
    </View>
  );
});
