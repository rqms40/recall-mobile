import { useState } from 'react';
import { View } from 'react-native';
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Files } from 'lucide-react-native';
import type { Claim } from '../ai/answers';
import type { Memory } from '../domain/memory';
import { SourceCard } from './source-card';
import { s, Tap, Txt, usePalette } from './glass';

type Actions = {
  byId: Map<string, Memory>;
  open: (note: Memory) => void;
  copy: (text: string) => void;
};

const size = 3;
function Pages({
  total,
  start,
  show,
  unit,
}: {
  total: number;
  start: number;
  show: (start: number) => void;
  unit: 'entries' | 'originals';
}) {
  const p = usePalette();
  if (total <= size) return null;
  const prev = start > 0;
  const next = start + size < total;
  return (
    <View style={[s.spread, { gap: 3 }]}>
      <Tap
        style={s.round}
        disabled={!prev}
        accessibilityState={{ disabled: !prev }}
        accessibilityLabel={'Previous recap ' + unit}
        onPress={() => show(start - size)}
      >
        <ChevronLeft color={prev ? p.accent : p.muted} size={21} />
      </Tap>
      <Txt
        accessibilityLiveRegion="polite"
        size={14}
        color={p.muted}
        weight={600}
        style={{ flexShrink: 1, textAlign: 'center' }}
      >
        {start + 1}–{Math.min(start + size, total)} of {total} {unit}
      </Txt>
      <Tap
        style={s.round}
        disabled={!next}
        accessibilityState={{ disabled: !next }}
        accessibilityLabel={'Next recap ' + unit}
        onPress={() => show(start + size)}
      >
        <ChevronRight color={next ? p.accent : p.muted} size={21} />
      </Tap>
    </View>
  );
}

function Entry({ item, byId, open, copy, previous }: Actions & { item: Claim; previous: string }) {
  const p = usePalette();
  const [expanded, toggle] = useState(false);
  const [start, show] = useState(0);
  const Arrow = expanded ? ChevronUp : ChevronDown;
  const total = item.sources.length;
  const at = item.text.indexOf(' · ');
  const when = item.text.slice(0, at);
  const text = item.text.slice(at + 3);
  return (
    <View style={{ borderTopWidth: 1, borderColor: p.rule }}>
      <Tap
        style={[s.row, { minHeight: 52, paddingVertical: 9, gap: 8 }]}
        accessibilityLabel={
          item.text.replace(/[.!]$/u, '') +
          ', ' +
          (expanded ? 'hide ' : 'show ') +
          (total === 1 ? 'original' : total + ' originals')
        }
        accessibilityState={{ expanded }}
        onPress={() => toggle((v) => !v)}
      >
        <View style={[s.grow, { gap: 3 }]}>
          {when !== previous && (
            <Txt size={13} weight={600} color={p.muted}>
              {when}
            </Txt>
          )}
          <Txt
            size={16}
            weight={600}
            style={{ lineHeight: 23 }}
            numberOfLines={expanded ? undefined : 3}
          >
            {text}
          </Txt>
        </View>
        {total > 1 && (
          <View style={[s.row, { gap: 4 }]}>
            <Files size={15} color={p.accent} />
            <Txt size={13} weight={700} color={p.accent}>
              {total}
            </Txt>
          </View>
        )}
        <Arrow color={p.accent} size={18} />
      </Tap>
      {expanded && (
        <View style={{ gap: 7, paddingBottom: 10 }}>
          {item.sources.slice(start, start + size).map(({ id }) => {
            const note = byId.get(id);
            return note && <SourceCard key={id} note={note} open={open} copy={copy} />;
          })}
          <Pages total={total} start={start} show={show} unit="originals" />
        </View>
      )}
    </View>
  );
}

// One large month must not create hundreds of native children in a chat cell.
// Page through all entries, keeping every original attached to its own claim.
export function RecapEntries({
  claims,
  period,
  ...actions
}: Actions & { claims: Claim[]; period: string }) {
  const [start, show] = useState(0);
  return (
    <View>
      {claims.slice(start, start + size).map((item, i) => (
        <Entry
          key={start + i}
          item={item}
          previous={i > 0 ? claims[start + i - 1]!.text.split(' · ', 1)[0]! : period}
          {...actions}
        />
      ))}
      <Pages total={claims.length} start={start} show={show} unit="entries" />
    </View>
  );
}
