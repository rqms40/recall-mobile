import Animated, { type SharedValue } from 'react-native-reanimated';
import Swipeable from 'react-native-gesture-handler/ReanimatedSwipeable';
import {
  Archive,
  ArchiveRestore,
  Check,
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
  Alert,
  BackHandler,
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
import { useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { selectionAsync } from 'expo-haptics';
import {
  conversations,
  organize,
  organizeGroup,
  rename,
  type ChatAction,
  type ChatEntry,
} from '../domain/history';
import { useSession } from '../storage/context';
import { Glass, Primary, s, Tap, Txt, usePalette, inputColors } from './glass';
import { Sheet } from './memories';
import { Mascot } from './mascot';
import { useHistoryActions } from './feedback';
import { radius, space } from './tokens';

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
  checked?: boolean;
  toggle: (id: string) => void;
  resume: (id: string) => void;
  options: (item: ChatEntry) => void;
  change: (entry: ChatEntry, action: ChatAction) => void;
};
const historyIconSize = 21;
const HistoryRow = memo(function HistoryRow({
  item,
  label,
  current,
  checked,
  toggle,
  resume,
  options,
  change,
}: RowProps) {
  const p = usePalette();
  const editing = checked !== undefined;
  const d = new Date(item.date);
  const pin = item.pinned ? 'unpin' : 'pin';
  const archive = item.archived ? 'unarchive' : 'archive';
  const Indicator = item.pinned ? Pin : item.archived ? Archive : MessageCircle;
  const swipe = (action: ChatAction, progress: SharedValue<number>, close: () => void) => {
    const Icon =
      action === 'pin'
        ? Pin
        : action === 'unpin'
          ? PinOff
          : action === 'archive'
            ? Archive
            : ArchiveRestore;
    return (
      // Swipeable keeps both actions mounted. Fade from zero so their rounded
      // edges cannot show through the closed row at fractional pixel positions.
      <Animated.View style={{ opacity: progress, minWidth: 92, maxWidth: '50%' }}>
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
              flex: 1,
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
      </Animated.View>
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
      {!editing && !label && (
        <View
          style={{
            height: StyleSheet.hairlineWidth,
            marginStart: historyIconSize + space.row,
            backgroundColor: p.rule,
          }}
        />
      )}
      <Swipeable
        key={editing ? 'select' : 'browse'}
        enabled={!editing}
        overshootLeft={false}
        overshootRight={false}
        renderLeftActions={
          editing
            ? undefined
            : (progress, _offset, methods) => swipe(pin, progress, () => methods.close())
        }
        renderRightActions={
          editing
            ? undefined
            : (progress, _offset, methods) => swipe(archive, progress, () => methods.close())
        }
      >
        <View
          style={[
            s.row,
            {
              gap: 0,
              backgroundColor: checked ? p.tint : p.base,
              marginVertical: editing ? 2 : 0,
              borderRadius: checked ? radius.control : 0,
            },
          ]}
        >
          <Tap
            style={[s.row, s.grow, { paddingVertical: 18 }]}
            accessibilityRole={editing ? 'checkbox' : 'button'}
            accessibilityState={editing ? { checked } : { selected: current }}
            accessibilityLabel={
              item.title +
              ', ' +
              hint +
              ', ' +
              time +
              (item.pinned ? ', Pinned' : '') +
              (item.archived ? ', Archived' : '')
            }
            accessibilityHint={editing ? undefined : 'Opens this chat. Hold for options.'}
            onLongPress={editing ? undefined : () => options(item)}
            onPress={() => (editing ? toggle(item.id) : resume(item.id))}
          >
            {editing ? (
              <View
                style={[
                  s.center,
                  {
                    width: 24,
                    height: 24,
                    marginLeft: 10,
                    borderRadius: 12,
                    borderWidth: 2,
                    borderColor: checked ? p.accent : p.muted,
                    backgroundColor: checked ? p.accent : 'transparent',
                  },
                ]}
              >
                {checked && <Check size={16} strokeWidth={3} color={p.base} />}
              </View>
            ) : (
              <Indicator
                size={historyIconSize}
                color={current ? p.accent : p.muted}
                strokeWidth={1.8}
              />
            )}
            <View style={[s.grow, { gap: 5, paddingRight: editing ? 10 : 0 }]}>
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
          {!editing && (
            <Tap
              accessibilityLabel={'Chat options, ' + item.title}
              onPress={() => options(item)}
              style={s.round}
            >
              <Ellipsis color={p.muted} size={22} />
            </Tap>
          )}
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
  const [selection, setSelection] = useState<Set<string>>();
  const editing = !!selection;
  const deferred = useDeferredValue(q);
  const [area, setArea] = useState<'active' | 'archived'>('active');
  const rows = useMemo(() => conversations(library, deferred, area), [library, deferred, area]);
  const [entry, select] = useState<ChatEntry>();
  const finish = useCallback(() => setSelection(undefined), []);
  const toggle = useCallback((id: string) => {
    setSelection((prev) => {
      if (!prev) return prev;
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }, []);
  useFocusEffect(
    useCallback(() => {
      if (!editing) return;
      const sub = BackHandler.addEventListener('hardwareBackPress', () => {
        finish();
        return true;
      });
      return () => sub.remove();
    }, [editing, finish]),
  );
  const picked = selection ? rows.filter((r) => selection.has(r.id)).map((r) => r.id) : [];
  const count = picked.length;
  const all = count > 0 && count === rows.length;
  function deleteSelected() {
    if (!count) return;
    const label = count === 1 ? '1 chat' : count + ' chats';
    Alert.alert(
      'Delete ' + label + '?',
      'Your saved memories will stay. You can briefly undo this deletion.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => {
            erase({ chats: picked });
            finish();
          },
        },
      ],
      { cancelable: true },
    );
  }
  function archiveSelected() {
    const archive = area === 'active';
    if (count && commit((state) => organizeGroup(state, picked, archive))) {
      finish();
      show((count === 1 ? 'Chat' : count + ' chats') + (archive ? ' archived' : ' unarchived'));
    }
  }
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
    <Sheet
      title={editing ? count + ' selected' : 'Chat history'}
      close={close}
      scroll={false}
      action={
        !editing && rows.length > 0 && deferred === q ? (
          <Tap
            accessibilityLabel="Select chats"
            onPress={() => {
              Keyboard.dismiss();
              clear();
              setSelection(new Set());
            }}
            style={[s.center, { minHeight: 48, paddingHorizontal: 10 }]}
          >
            <Txt color={p.accent} weight={700}>
              Select
            </Txt>
          </Tap>
        ) : undefined
      }
      done={
        editing ? (
          <Tap
            accessibilityLabel="Done selecting chats"
            onPress={finish}
            style={[s.round, { backgroundColor: p.accent }]}
          >
            <Check color={p.base} size={24} />
          </Tap>
        ) : undefined
      }
    >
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
      {editing && (
        <View style={[s.spread, s.pad, { minHeight: 48 }]}>
          <Txt numberOfLines={1} style={s.grow} size={14} color={p.muted}>
            {(area === 'active' ? 'Chats' : 'Archived') +
              (q.trim() ? ' · “' + q.trim() + '”' : '') +
              ' · ' +
              rows.length}
          </Txt>
          <Tap
            onPress={() => setSelection(new Set(all ? [] : rows.map((row) => row.id)))}
            style={[s.center, { minHeight: 48 }]}
          >
            <Txt weight={700} color={p.accent}>
              {all ? 'Deselect all' : 'Select all'}
            </Txt>
          </Tap>
        </View>
      )}
      {!empty && !editing && (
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
      {!empty && !editing && (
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
              toggle={toggle}
              checked={selection?.has(item.id)}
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
      {editing && (
        <View
          style={[
            s.pad,
            s.row,
            {
              borderTopWidth: StyleSheet.hairlineWidth,
              borderTopColor: p.rule,
              backgroundColor: p.base,
              paddingVertical: 10,
            },
          ]}
        >
          <Tap
            disabled={!count}
            accessibilityState={{ disabled: !count }}
            onPress={archiveSelected}
            style={[
              s.row,
              s.center,
              s.grow,
              {
                paddingHorizontal: 8,
                minHeight: 52,
                borderRadius: radius.control,
                backgroundColor: p.panel,
                gap: 6,
              },
            ]}
          >
            {area === 'active' ? (
              <Archive size={19} color={count ? p.accent : p.muted} />
            ) : (
              <ArchiveRestore size={19} color={count ? p.accent : p.muted} />
            )}
            <Txt
              style={{ flexShrink: 1 }}
              weight={700}
              size={15}
              color={count ? p.accent : p.muted}
            >
              {area === 'active' ? 'Archive' : 'Unarchive'}
            </Txt>
          </Tap>
          <Tap
            disabled={!count}
            accessibilityState={{ disabled: !count }}
            onPress={deleteSelected}
            style={[
              s.row,
              s.center,
              s.grow,
              {
                paddingHorizontal: 8,
                minHeight: 52,
                borderRadius: radius.control,
                backgroundColor: count ? p.danger + '18' : p.panel,
                gap: 6,
              },
            ]}
          >
            <Trash2 size={19} color={count ? p.danger : p.muted} />
            <Txt
              weight={700}
              size={15}
              color={count ? p.danger : p.muted}
              style={{ flexShrink: 1 }}
            >
              Delete
            </Txt>
          </Tap>
        </View>
      )}
      {toast}
    </Sheet>
  );
}
