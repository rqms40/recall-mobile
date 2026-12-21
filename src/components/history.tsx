import Swipeable from 'react-native-gesture-handler/ReanimatedSwipeable';
import {
  Archive,
  ArchiveRestore,
  Pin,
  PinOff,
  Ellipsis,
  MessageCircle,
  Pencil,
  Search,
  Trash2,
  X,
} from 'lucide-react-native';
import { memo, useCallback, useDeferredValue, useMemo, useState } from 'react';
import {
  FlatList,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { selectionAsync } from 'expo-haptics';
import {
  conversations,
  organize,
  rename,
  type ChatAction,
  type ChatEntry,
} from '../domain/history';
import { useSession } from '../storage/context';
import { Glass, Primary, s, Tap, Txt, usePalette, inputColors } from './glass';
import { Sheet } from './memories';
import { Mascot } from './mascot';
import { useHistoryActions } from './feedback';
import { radius } from './tokens';

function daysAgo(timestamp: number, now: Date) {
  const d = new Date(timestamp);
  return (
    (Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) -
      Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())) /
    86400000
  );
}

function section(date: number, now: Date) {
  const days = daysAgo(date, now);
  return days === 0
    ? 'Today'
    : days === 1
      ? 'Yesterday'
      : days > 1 && days < 7
        ? 'This week'
        : 'Earlier';
}

type RowProps = {
  item: ChatEntry;
  label?: string;
  current: boolean;
  resume: (id: string) => void;
  options: (item: ChatEntry) => void;
  change: (entry: ChatEntry, action: ChatAction) => void;
};
const HistoryRow = memo(function HistoryRow({
  item,
  label,
  current,
  resume,
  options,
  change,
}: RowProps) {
  const p = usePalette();
  const d = new Date(item.date);
  const pin = item.pinned ? 'unpin' : 'pin';
  const archive = item.archived ? 'unarchive' : 'archive';
  const Indicator = item.pinned ? Pin : item.archived ? Archive : MessageCircle;
  const swipe = (action: ChatAction, close: () => void) => {
    const Icon =
      action === 'pin'
        ? Pin
        : action === 'unpin'
          ? PinOff
          : action === 'archive'
            ? Archive
            : ArchiveRestore;
    return (
      <Tap
        accessible={false}
        importantForAccessibility="no-hide-descendants"
        accessibilityElementsHidden
        onPress={() => {
          close();
          change(item, action);
        }}
        style={[
          s.center,
          {
            minWidth: 92,
            maxWidth: '50%',
            backgroundColor: p.tint,
            borderRadius: radius.control,
            gap: 4,
            padding: 10,
          },
        ]}
      >
        <Icon color={p.accent} size={19} />
        <Txt size={14} color={p.accent} weight={700}>
          {action[0]!.toUpperCase() + action.slice(1)}
        </Txt>
      </Tap>
    );
  };
  const time =
    daysAgo(item.date, new Date()) < 2
      ? d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
      : d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
  const hint = item.count === 1 ? '1 message' : item.count + ' messages';
  return (
    <>
      {label && (
        <Txt
          weight={700}
          size={14}
          color={p.muted}
          accessibilityRole="header"
          style={{ marginTop: 20, marginBottom: 4 }}
        >
          {label}
        </Txt>
      )}
      <Swipeable
        overshootLeft={false}
        overshootRight={false}
        renderLeftActions={(_progress, _offset, methods) => swipe(pin, () => methods.close())}
        renderRightActions={(_progress, _offset, methods) => swipe(archive, () => methods.close())}
      >
        <View
          style={[
            s.row,
            {
              gap: 0,
              // The two swipe controls stay mounted underneath the moving row.
              backgroundColor: p.base,
              borderBottomWidth: StyleSheet.hairlineWidth,
              borderBottomColor: p.rule,
            },
          ]}
        >
          <Tap
            style={[s.row, s.grow, { paddingVertical: 18 }]}
            accessibilityState={{ selected: current }}
            accessibilityLabel={
              item.title +
              ', ' +
              hint +
              ', ' +
              time +
              (item.pinned ? ', Pinned' : '') +
              (item.archived ? ', Archived' : '')
            }
            accessibilityHint="Opens this chat. Hold for options."
            onLongPress={() => options(item)}
            onPress={() => resume(item.id)}
          >
            <Indicator size={21} color={current ? p.accent : p.muted} strokeWidth={1.8} />
            <View style={[s.grow, { gap: 5 }]}>
              <Txt numberOfLines={2} weight={600} size={16}>
                {item.title}
              </Txt>
              {item.preview && (
                <Txt numberOfLines={1} size={14} color={p.muted}>
                  {item.preview}
                </Txt>
              )}
              <Txt size={13} color={current ? p.accent : p.muted}>
                {current ? 'Open · ' : ''}
                {hint} · {time}
              </Txt>
            </View>
          </Tap>
          <Tap
            accessibilityLabel={'Chat options, ' + item.title}
            onPress={() => options(item)}
            style={s.round}
          >
            <Ellipsis color={p.muted} size={22} />
          </Tap>
        </View>
      </Swipeable>
    </>
  );
});

function Options({
  entry,
  close,
  save,
  change,
  erase,
}: {
  entry: ChatEntry;
  close: () => void;
  save: (name: string) => void;
  change: (entry: ChatEntry, action: ChatAction) => void;
  erase: () => void;
}) {
  const p = usePalette();
  const insets = useSafeAreaInsets();
  const [step, setStep] = useState<'actions' | 'delete' | 'rename'>('actions');
  const [name, setName] = useState(entry.custom ?? '');
  const title =
    step === 'rename' ? 'Rename chat' : step === 'delete' ? 'Delete this chat?' : entry.title;
  return (
    <Modal
      transparent
      onRequestClose={close}
      animationType={p.motion ? 'fade' : 'none'}
      statusBarTranslucent
    >
      <KeyboardAvoidingView
        style={[s.grow, { justifyContent: 'flex-end', paddingTop: insets.top + 12 }]}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <Pressable
          style={[StyleSheet.absoluteFill, { backgroundColor: '#04142C70' }]}
          onPress={close}
          accessible={false}
        />
        <View
          accessibilityViewIsModal
          style={[
            s.pad,
            {
              flexShrink: 1,
              backgroundColor: p.solid,
              borderTopRightRadius: 22,
              borderTopLeftRadius: 22,
              paddingBottom: insets.bottom + 10,
            },
          ]}
        >
          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ paddingTop: 20, gap: 8 }}
          >
            <Txt
              accessibilityRole="header"
              size={20}
              weight={700}
              numberOfLines={2}
              style={{ marginBottom: 8 }}
            >
              {title}
            </Txt>
            {step === 'actions' && (
              <>
                <Tap onPress={() => setStep('rename')} style={[s.row, { minHeight: 52 }]}>
                  <Pencil size={20} color={p.ink} />
                  <Txt weight={600}>Rename chat</Txt>
                </Tap>
                <Tap
                  style={[s.row, { minHeight: 52 }]}
                  onPress={() => change(entry, entry.pinned ? 'unpin' : 'pin')}
                >
                  {entry.pinned ? (
                    <PinOff size={20} color={p.ink} />
                  ) : (
                    <Pin size={20} color={p.ink} />
                  )}
                  <Txt weight={600}>{entry.pinned ? 'Unpin chat' : 'Pin chat'}</Txt>
                </Tap>
                <Tap
                  style={[s.row, { minHeight: 52 }]}
                  onPress={() => change(entry, entry.archived ? 'unarchive' : 'archive')}
                >
                  {entry.archived ? (
                    <ArchiveRestore size={20} color={p.ink} />
                  ) : (
                    <Archive size={20} color={p.ink} />
                  )}
                  <Txt weight={600}>{entry.archived ? 'Unarchive chat' : 'Archive chat'}</Txt>
                </Tap>
                <Tap onPress={() => setStep('delete')} style={[s.row, { minHeight: 52 }]}>
                  <Trash2 size={20} color={p.danger} />
                  <Txt weight={600} color={p.danger}>
                    Delete chat
                  </Txt>
                </Tap>
              </>
            )}
            {step === 'rename' && (
              <>
                <TextInput
                  autoFocus
                  selectTextOnFocus
                  maxLength={80}
                  importantForAutofill="no"
                  autoComplete="off"
                  autoCorrect={false}
                  spellCheck={false}
                  accessibilityLabel="Chat name"
                  placeholder="Chat name"
                  returnKeyType="done"
                  placeholderTextColor={p.muted}
                  {...inputColors(p)}
                  value={name}
                  onChangeText={setName}
                  onSubmitEditing={() => {
                    if (name.trim()) save(name);
                  }}
                  style={[
                    s.field,
                    {
                      minHeight: 54,
                      padding: 12,
                      color: p.ink,
                      borderRadius: radius.control,
                      borderColor: p.accent,
                      borderWidth: 1,
                      marginBottom: 8,
                    },
                  ]}
                />
                <Primary label="Save name" disabled={!name.trim()} press={() => save(name)} />
              </>
            )}
            {step === 'delete' && (
              <>
                <Txt color={p.muted} style={{ paddingBottom: 12 }}>
                  This removes the conversation from History. Your memories will stay. You can undo
                  this briefly.
                </Txt>
                <Tap
                  onPress={erase}
                  style={[
                    s.center,
                    { borderRadius: radius.control, minHeight: 54, backgroundColor: p.danger },
                  ]}
                >
                  <Txt weight={700} color={p.solid} style={{ padding: 12 }}>
                    Delete chat
                  </Txt>
                </Tap>
              </>
            )}
            <Tap accessibilityLabel="Cancel" style={[s.center, { minHeight: 52 }]} onPress={close}>
              <Txt weight={600} color={p.muted}>
                Cancel
              </Txt>
            </Tap>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

export function History({ close, resume }: { close: () => void; resume: (id: string) => void }) {
  const { library, chat, commit } = useSession();
  const p = usePalette();
  const { show, toast, erase, clear } = useHistoryActions();
  const [q, setQuery] = useState('');
  const deferred = useDeferredValue(q);
  const [area, setArea] = useState<'active' | 'archived'>('active');
  const rows = useMemo(() => conversations(library, deferred, area), [library, deferred, area]);
  const [entry, select] = useState<ChatEntry>();
  const options = useCallback(
    (item: ChatEntry) => {
      clear();
      Keyboard.dismiss();
      select(item);
      void selectionAsync().catch(() => {});
    },
    [clear],
  );
  const change = useCallback(
    (entry: ChatEntry, action: ChatAction) => {
      Keyboard.dismiss();
      select(undefined);
      if (commit((state) => organize(state, entry.id, action))) {
        show(
          {
            pin: 'Chat pinned',
            unpin: 'Chat unpinned',
            archive: 'Chat archived',
            unarchive: 'Chat unarchived',
          }[action],
        );
      }
    },
    [commit, show],
  );
  const now = new Date();
  const empty = !library.turns.length;
  return (
    <Sheet title="Chat history" close={close} scroll={false}>
      {entry && (
        <Options
          entry={entry}
          change={change}
          close={() => select(undefined)}
          save={(name) => {
            if (commit((latest) => rename(latest, entry.id, name))) {
              select(undefined);
              show('Chat renamed');
            }
          }}
          erase={() => {
            select(undefined);
            erase({ chat: entry.id });
          }}
        />
      )}
      {!empty && (
        <Glass
          r={radius.control}
          style={[s.row, { marginHorizontal: 20, paddingHorizontal: 14, minHeight: 50 }]}
        >
          <Search color={p.muted} size={19} />
          <TextInput
            style={[s.grow, s.field, { minHeight: 48, color: p.ink }]}
            importantForAutofill="no"
            autoComplete="off"
            autoCorrect={false}
            spellCheck={false}
            accessibilityLabel="Search chats"
            placeholder="Search chats"
            placeholderTextColor={p.muted}
            {...inputColors(p)}
            value={q}
            onChangeText={setQuery}
            returnKeyType="search"
          />
          {!!q && (
            <Tap accessibilityLabel="Clear search" style={s.round} onPress={() => setQuery('')}>
              <X color={p.muted} size={18} />
            </Tap>
          )}
        </Glass>
      )}
      {!empty && (
        <View style={[s.row, s.pad, { marginTop: 12, gap: 6 }]}>
          {(['active', 'archived'] as const).map((key) => (
            <Tap
              key={key}
              accessibilityRole="tab"
              accessibilityState={{ selected: key === area }}
              style={[
                s.grow,
                s.center,
                {
                  minHeight: 48,
                  borderRadius: radius.control,
                  backgroundColor: key === area ? p.tint : p.panel,
                  paddingHorizontal: 8,
                },
              ]}
              onPress={() => {
                clear();
                setArea(key);
              }}
            >
              <Txt size={15} weight={700} color={key === area ? p.accent : p.muted}>
                {key === 'active' ? 'Chats' : 'Archived'}
              </Txt>
            </Tap>
          ))}
        </View>
      )}
      <FlatList
        key={area}
        data={rows}
        style={[s.grow, { backgroundColor: p.base, marginTop: 6 }]}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        initialNumToRender={10}
        maxToRenderPerBatch={8}
        windowSize={7}
        keyExtractor={(row) => row.id}
        contentContainerStyle={[s.pad, { paddingBottom: 24 }]}
        renderItem={({ item, index }) => {
          const label = item.pinned ? 'Pinned' : section(item.date, now);
          const previous = rows[index - 1];
          return (
            <HistoryRow
              item={item}
              change={change}
              current={chat === item.id}
              resume={resume}
              options={options}
              label={
                previous && (previous.pinned ? 'Pinned' : section(previous.date, now)) === label
                  ? undefined
                  : label
              }
            />
          );
        }}
        ListEmptyComponent={
          <View style={[s.center, s.stack, { paddingVertical: 48 }]}>
            <Mascot size={116} state={empty ? 'idle' : 'unsure'} />
            <Txt weight={700} size={21}>
              {empty
                ? 'No chats yet'
                : q.trim()
                  ? 'No chats found'
                  : area === 'archived'
                    ? 'No archived chats'
                    : 'No active chats'}
            </Txt>
            <Txt color={p.muted} style={{ textAlign: 'center' }}>
              {empty
                ? 'Your conversations will appear here.'
                : q.trim()
                  ? 'Try another title or keyword.'
                  : area === 'archived'
                    ? 'Archive a chat from its menu or swipe left.'
                    : 'See Archived for earlier conversations.'}
            </Txt>
          </View>
        }
      />
      {toast}
    </Sheet>
  );
}
