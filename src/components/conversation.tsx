import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, FlatList, Pressable, View } from 'react-native';
import {
  ArrowDown,
  CornerUpLeft,
  Copy,
  Flag,
  Pencil,
  Trash2,
  Volume2,
  RotateCcw,
} from 'lucide-react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import type { Progress } from '../ai/use-assistant';
import type { ModelKind } from '../ai/provider';
import { type Pose } from '../domain/companion';
import { type HistoryTarget } from '../domain/history';
import { sourceIds, type Memory, type Turn } from '../domain/memory';
import { useSession } from '../storage/context';
import { axisFor } from '../ai/temporal';
import { chatLayout, clockTime, followUp, replyParts } from '../ai/chat-view';
import { RecapEntries } from './recap';
import { SourceCard, DayDivider } from './source-card';
import { present } from '../ai/presentation';
import { nearLatest, pageOf, plainText } from '../ai/format-chat';
import { FormattedReply } from './formatted-reply';
import { Mascot } from './mascot';
import { s, Tap, Txt, usePalette } from './glass';
import { motion } from './tokens';

type Actions = {
  read?: (turn: Turn) => void;
  spoken?: string;
  copy: (text: string) => void;
  report: (provider: ModelKind) => void;
  open: (note: Memory) => void;
  erase: (target: HistoryTarget) => void;
  stop: () => void;
  retry?: (turn: Turn) => void;
  progress?: Progress;
  compose?: (text: string) => void;
};
type BubbleProps = Actions & {
  turn: Turn;
  byId: Map<string, Memory>;
  history?: Turn[];
  busy: boolean;
  pose?: Pose;
  day?: string;
  fresh: boolean;
};

// Only whole verified claims enter the visible stream. A one-line model
// response is atomic. The complete text is always available to assistive tech.
function Reply({ parts, stream }: { parts: string[]; stream: boolean }) {
  const [visible, reveal] = useState(stream ? 1 : parts.length);
  const count = stream ? Math.min(visible, parts.length) : parts.length;
  useEffect(() => {
    if (count >= parts.length) return;
    const frame = requestAnimationFrame(() => reveal((n) => n + 1));
    return () => cancelAnimationFrame(frame);
  }, [count, parts.length]);
  return (
    <Txt
      accessibilityLiveRegion="polite"
      accessibilityLabel={parts.join('\n')}
      size={17}
      weight={600}
      style={{ lineHeight: 26 }}
    >
      {parts.slice(0, count).join('\n')}
    </Txt>
  );
}

const Response = memo(
  function Response({
    turn,
    history,
    byId,
    pose,
    busy,
    retry,
    progress,
    stop,
    erase,
    open,
    copy,
    report,
    day,
    fresh,
    compose,
    read,
    spoken,
  }: BubbleProps) {
    const p = usePalette();
    const notes = useMemo(
      () =>
        sourceIds(turn)
          .map((id) => byId.get(id))
          .filter((m): m is Memory => !!m),
      [turn, byId],
    );
    const view = useMemo(() => present(turn, notes, history), [turn, notes, history]);
    const { quote, heading, label, reply, excerptOnly, reportProvider } = view;
    const uncertain =
      view.status === 'unknown' || view.status === 'ambiguous' || view.status === 'stale';
    const gesture = uncertain && (pose === 'remembering' || pose === 'answering') ? 'unsure' : pose;
    const [more, expand] = useState(false);
    const recap = view.status === 'answer' ? view.recap : undefined;
    const parts = reply ? replyParts(view) : [heading];
    const incomplete =
      !!(turn.dialogue && ['failed', 'expired', 'stopped'].includes(turn.dialogue.state)) ||
      turn.method === 'search';
    const status =
      progress?.phase === 'searching'
        ? 'Searching memories…'
        : progress?.phase === 'loading'
          ? 'Loading model…'
          : 'Writing a reply…';
    const suggestion =
      compose && !busy && (view.status === 'answer' || !turn.question)
        ? recap
          ? recap.followUp
          : followUp(turn, notes)
        : undefined;
    const caption = excerptOnly ? label + ' · excerpt selection' : label;
    const cited = turn.dialogue?.state === 'complete' ? turn.dialogue.reference : undefined;
    const original =
      cited && reply
        ? history?.find((t) => t.id === cited && t.chat === turn.chat)?.question
        : undefined;
    const single = notes.length === 1 ? notes[0] : undefined;
    const question = turn.question;
    const replay = spoken === turn.id;
    const SpeakIcon = replay ? RotateCcw : Volume2;
    const formatted = turn.dialogue?.state === 'complete' && reply;
    const copyText = formatted
      ? plainText(formatted)
      : question && view.status !== 'sample'
        ? (reply ?? heading)
        : single?.text;
    function copyQuestion() {
      if (question)
        Alert.alert('Question', undefined, [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Copy question', onPress: () => copy(question) },
        ]);
    }
    return (
      <Animated.View
        entering={p.motion && fresh ? FadeIn.duration(motion.quick) : undefined}
        style={{ gap: 13, paddingVertical: 8 }}
      >
        {day && <DayDivider day={day} />}
        {question && (
          <Pressable
            accessibilityRole="text"
            onLongPress={copyQuestion}
            accessibilityActions={[{ name: 'copy', label: 'Copy question' }]}
            onAccessibilityAction={(e) => {
              if (e.nativeEvent.actionName === 'copy') copy(question);
            }}
            style={({ pressed }) => ({
              alignSelf: 'flex-end',
              maxWidth: '90%',
              backgroundColor: p.bubble,
              paddingVertical: 12,
              paddingHorizontal: 17,
              borderRadius: 21,
              borderBottomRightRadius: 7,
              opacity: pressed ? 0.75 : 1,
            })}
          >
            <Txt style={{ lineHeight: 24 }}>{question}</Txt>
          </Pressable>
        )}
        <View>
          <View
            style={[
              s.row,
              { gap: 10, marginBottom: notes.length ? 9 : 0, alignItems: 'flex-start' },
            ]}
          >
            {gesture && <Mascot size={52} state={gesture} />}
            <View style={[s.grow, { alignSelf: 'center' }]}>
              {busy && incomplete && progress?.body ? (
                <FormattedReply text={progress.body} busy />
              ) : busy && incomplete ? (
                <Txt weight={600} color={p.muted} size={15} accessibilityLiveRegion="polite">
                  {status}
                </Txt>
              ) : formatted ? (
                <FormattedReply text={formatted} />
              ) : recap ? (
                <View
                  accessible
                  accessibilityLabel={recap.title}
                  accessibilityRole="header"
                  style={{ gap: 3 }}
                >
                  <Txt size={17} weight={700}>
                    {recap.heading}
                  </Txt>
                  <Txt size={14} color={p.muted} weight={600}>
                    {recap.period}
                  </Txt>
                </View>
              ) : (
                <Reply parts={parts} stream={fresh && p.motion && !p.reader} />
              )}
            </View>
          </View>
          {original && (
            <View
              style={{
                borderLeftColor: p.accent,
                borderLeftWidth: 3,
                marginVertical: 6,
                padding: 10,
                backgroundColor: p.tint,
              }}
            >
              <Txt size={13} weight={700} color={p.accent}>
                From this chat
              </Txt>
              <Txt size={15}>{original}</Txt>
            </View>
          )}
          {busy && (
            <View style={[s.spread, { minHeight: 48, marginBottom: 4 }]}>
              <Txt size={13} color={p.muted} style={s.grow} accessibilityLiveRegion="polite">
                {incomplete && !progress?.body ? '' : status}
              </Txt>
              <Tap onPress={stop} style={[s.center, { minHeight: 48, minWidth: 52 }]}>
                <Txt weight={700} color={p.accent}>
                  Stop
                </Txt>
              </Tap>
            </View>
          )}
          {incomplete && !busy && retry && (
            <Tap
              onPress={() => retry(turn)}
              style={{
                minHeight: 48,
                alignSelf: 'flex-start',
                paddingHorizontal: 12,
                justifyContent: 'center',
                borderRadius: 14,
                backgroundColor: p.tint,
              }}
            >
              <Txt color={p.accent} size={15} weight={700}>
                Retry
              </Txt>
            </Tap>
          )}
          {recap ? (
            <RecapEntries
              period={recap.period}
              claims={view.claims}
              byId={byId}
              copy={copy}
              open={open}
            />
          ) : (
            <View style={{ gap: 7 }}>
              {(more ? notes : notes.slice(0, 2)).map((note) => (
                <SourceCard
                  key={note.id}
                  note={note}
                  open={open}
                  copy={copy}
                  highlight={quote && turn.answer?.sourceId === note.id ? turn.answer : undefined}
                />
              ))}
              {notes.length > 2 && (
                <Tap
                  style={[s.center, { minHeight: 48 }]}
                  accessibilityState={{ expanded: more }}
                  onPress={() => expand(!more)}
                >
                  <Txt size={14} color={p.accent} weight={700}>
                    {more ? 'Show fewer sources' : 'Show all ' + notes.length + ' sources'}
                  </Txt>
                </Tap>
              )}
            </View>
          )}
          <View style={[s.row, { gap: 1, flexWrap: 'wrap' }]}>
            {read &&
              question &&
              !incomplete &&
              !busy &&
              view.status !== 'stale' &&
              (!turn.dialogue || reply) && (
                <Tap
                  style={s.round}
                  accessibilityLabel={replay ? 'Replay reply' : 'Read reply aloud'}
                  onPress={() => read(turn)}
                >
                  <SpeakIcon color={p.accent} size={19} />
                </Tap>
              )}
            {!incomplete && !busy && copyText && (
              <Tap
                style={s.round}
                accessibilityLabel={
                  question && view.status !== 'sample' ? 'Copy answer' : 'Copy source text'
                }
                onPress={() => copy(copyText)}
              >
                <Copy color={p.muted} size={17} />
              </Tap>
            )}
            {!incomplete && !busy && reportProvider && (
              <Tap
                style={s.round}
                accessibilityLabel="Report AI reply"
                accessibilityHint="Choose a reason and review what would be sent."
                onPress={() => report(reportProvider)}
              >
                <Flag color={p.muted} size={17} />
              </Tap>
            )}
            {single && (
              <Tap style={s.round} accessibilityLabel="Edit memory" onPress={() => open(single)}>
                <Pencil color={p.muted} size={17} />
              </Tap>
            )}
            <Tap
              style={s.round}
              accessibilityLabel="Delete message"
              accessibilityHint="Removes this exchange. Memories will stay."
              onPress={() => erase({ chat: turn.chat, turn: turn.id })}
            >
              <Trash2 color={p.muted} size={17} />
            </Tap>
            <View
              style={{
                flexGrow: 1,
                flexShrink: 1,
                flexBasis: 120,
                flexDirection: 'row',
                alignItems: 'center',
                flexWrap: 'wrap',
                justifyContent: 'flex-end',
                columnGap: 10,
                rowGap: 3,
                paddingVertical: 5,
                paddingLeft: 12,
              }}
            >
              {!!question && (
                <Txt color={p.muted} size={12} weight={600} style={{ textAlign: 'right' }}>
                  {caption}
                </Txt>
              )}
              <Txt color={p.muted} size={12}>
                {clockTime(turn)}
              </Txt>
            </View>
          </View>
          {compose && suggestion && (
            <Tap
              style={[
                s.row,
                { gap: 8, minHeight: 48, alignSelf: 'flex-start', paddingHorizontal: 6 },
              ]}
              accessibilityHint="Puts this question in the composer for you to review."
              onPress={() => compose(suggestion)}
            >
              <CornerUpLeft size={17} color={p.accent} />
              <Txt size={15} weight={600} color={p.accent} style={{ flexShrink: 1 }}>
                {suggestion}
              </Txt>
            </Tap>
          )}
        </View>
      </Animated.View>
    );
  },
  (a, b) =>
    a.turn === b.turn &&
    a.read === b.read &&
    a.spoken === b.spoken &&
    a.history === b.history &&
    a.busy === b.busy &&
    a.retry === b.retry &&
    a.progress === b.progress &&
    a.pose === b.pose &&
    a.compose === b.compose &&
    a.day === b.day &&
    a.fresh === b.fresh &&
    a.erase === b.erase &&
    a.stop === b.stop &&
    a.open === b.open &&
    a.report === b.report &&
    a.copy === b.copy &&
    (a.byId === b.byId || sourceIds(a.turn).every((id) => a.byId.get(id) === b.byId.get(id))),
);

type TimelineProps = Actions & { turns: Turn[]; memories: Memory[]; pose?: Pose; pending?: string };
export const Conversation = memo(function Conversation({
  turns,
  memories,
  pose,
  pending,
  progress,
  retry,
  open,
  erase,
  copy,
  report,
  stop,
  compose,
  read,
  spoken,
}: TimelineProps) {
  const { library } = useSession();
  const { reader, solid, accent, edge } = usePalette();
  const [anchor, setAnchor] = useState(() => pageOf(turns).rows[0]?.id);
  const page = useMemo(() => pageOf(turns, anchor), [turns, anchor]);
  const { rows, latest, day } = useMemo(() => chatLayout(page.rows, reader), [page, reader]);
  const byId = useMemo(() => new Map(memories.map((m) => [m.id, m])), [memories]);
  const list = useRef<FlatList<Turn>>(null);
  const [openedAt] = useState(() => turns.at(-1)?.id);
  const row = useCallback(
    ({ item, index }: { item: Turn; index: number }) => (
      <Response
        turn={item}
        read={read}
        spoken={item.id === spoken ? spoken : undefined}
        day={day(index)}
        fresh={index === latest && item.id !== openedAt}
        compose={index === latest ? compose : undefined}
        history={
          item.question &&
          (item.dialogue?.state === 'quote' ||
            (item.dialogue?.state === 'complete' && item.dialogue.reference) ||
            item.method === 'context' ||
            axisFor(item.question) === 'discussed')
            ? library.turns
            : undefined
        }
        byId={byId}
        pose={index === latest ? pose : undefined}
        busy={pending === item.id}
        progress={pending === item.id ? progress : undefined}
        retry={index === latest ? retry : undefined}
        open={open}
        erase={erase}
        copy={copy}
        report={report}
        stop={stop}
      />
    ),
    [
      byId,
      read,
      spoken,
      pose,
      pending,
      progress,
      retry,
      open,
      erase,
      copy,
      report,
      stop,
      library.turns,
      day,
      latest,
      openedAt,
      compose,
    ],
  );
  // Keep the reader's chronological order and focus. Inverted lists have
  // their zero offset at the latest reply, including while it is growing.
  const following = useRef(!reader);
  const [jump, showJump] = useState(false);
  const revealNew = useCallback(() => {
    if (!following.current) return;
    if (reader) list.current?.scrollToEnd({ animated: false });
    else list.current?.scrollToOffset({ offset: 0, animated: false });
  }, [reader]);
  const loadEarlier = useCallback(() => {
    if (page.older) setAnchor(page.older);
  }, [page.older]);
  const earlier = page.older ? (
    <Tap onPress={loadEarlier} style={[s.center, { minHeight: 48 }]}>
      <Txt color={accent} weight={700} size={14}>
        Load older messages
      </Txt>
    </Tap>
  ) : undefined;
  return (
    <View style={s.grow}>
      <FlatList
        ref={list}
        data={rows}
        key={reader ? 'reader' : 'latest'}
        inverted={!reader}
        renderItem={row}
        keyExtractor={key}
        style={s.grow}
        contentContainerStyle={[
          s.pad,
          { flexGrow: 1, justifyContent: reader ? 'flex-start' : 'flex-end', paddingVertical: 6 },
        ]}
        onContentSizeChange={revealNew}
        onLayout={revealNew}
        maintainVisibleContentPosition={{
          minIndexForVisible: 0,
          autoscrollToTopThreshold: reader ? undefined : 88,
        }}
        ListHeaderComponent={reader ? earlier : undefined}
        ListFooterComponent={reader ? undefined : earlier}
        onEndReached={reader ? undefined : loadEarlier}
        onEndReachedThreshold={0.45}
        onScroll={({ nativeEvent: e }) => {
          const near = nearLatest(
            reader,
            e.contentOffset.y,
            e.contentSize.height,
            e.layoutMeasurement.height,
          );
          following.current = near;
          showJump(!near);
        }}
        scrollEventThrottle={80}
        initialNumToRender={5}
        maxToRenderPerBatch={5}
        windowSize={5}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        showsVerticalScrollIndicator={false}
      />
      {jump && (
        <Tap
          accessibilityLabel="Jump to latest"
          style={[
            s.row,
            {
              position: 'absolute',
              right: 14,
              bottom: 8,
              backgroundColor: solid,
              borderWidth: 1,
              borderColor: edge,
              borderRadius: 24,
              paddingHorizontal: 14,
              minHeight: 48,
              gap: 6,
            },
          ]}
          onPress={() => {
            following.current = true;
            revealNew();
            showJump(false);
          }}
        >
          <ArrowDown color={accent} size={17} />
          <Txt color={accent} size={14} weight={700}>
            Latest
          </Txt>
        </Tap>
      )}
    </View>
  );
});
function key(turn: Turn) {
  return turn.id;
}
