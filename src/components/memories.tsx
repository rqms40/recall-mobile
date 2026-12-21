import { interpretNote, readDate } from '../domain/temporal';
import { EventControl, useToday } from './calendar';
import { formatStamp, localDay, stamp, type EventDate } from '../domain/dates';
import { useSession } from '../storage/context';
import { Review } from './review';
import { suggest, type Suggestion } from '../domain/review';
import { CategoryChips } from './category-chips';
import { useMemo, useState } from 'react';
import { usePreventRemove } from 'expo-router';
import {
  Alert,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Bookmark, Heart, MapPin, Package, X } from 'lucide-react-native';
import { Glass, Tap, Txt, Primary, Circle, usePalette, s, Sky, inputColors } from './glass';
import {
  categoriesOf,
  withCategories,
  classify,
  type Category,
  type Memory,
} from '../domain/memory';

const categoriesArt = {
  Places: [MapPin, '#2455D6', '#E3EEFF'],
  People: [Heart, '#B84161', '#FFE6EB'],
  Things: [Package, '#925707', '#FFF1CB'],
  Notes: [Bookmark, '#147265', '#DAF7EE'],
} as const;
export function CategoryIcon({ category }: { category: Category }) {
  const [Icon, color, backgroundColor] = categoriesArt[category];
  return (
    <View style={[s.center, { width: 36, height: 36, borderRadius: 12, backgroundColor }]}>
      <Icon color={color} size={20} />
    </View>
  );
}
export function confirmDelete(erase: () => void) {
  Alert.alert(
    'Delete this memory?',
    'This removes the memory and its linked chat entries. You can undo this briefly.',
    [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: erase },
    ],
  );
}
export function Sheet({
  title,
  close,
  children,
  scroll = true,
  action,
  done,
}: {
  scroll?: boolean;
  action?: React.ReactNode;
  done?: React.ReactNode;
  title: string;
  close: () => void;
  children: React.ReactNode;
}) {
  const p = usePalette();
  return (
    <View style={[s.grow, { backgroundColor: p.base }]}>
      <Sky />
      <SafeAreaView
        style={s.grow}
        edges={Platform.OS === 'android' ? ['top', 'bottom'] : ['bottom']}
      >
        <KeyboardAvoidingView
          style={s.grow}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
          <View style={[s.spread, s.pad, { paddingVertical: 14 }]}>
            <Txt style={s.grow} accessibilityRole="header" weight={700} size={25}>
              {title}
            </Txt>
            {action}
            {done ?? <Circle label="Close" icon={X} press={close} />}
          </View>
          {scroll ? (
            <ScrollView contentContainerStyle={s.body} keyboardShouldPersistTaps="handled">
              {children}
            </ScrollView>
          ) : (
            children
          )}
        </KeyboardAvoidingView>
      </SafeAreaView>
    </View>
  );
}
export function Editor({
  memory,
  chatId,
  save,
  erase,
  close,
}: {
  memory?: Memory;
  chatId?: string;
  save: (m: Memory) => boolean;
  erase: (id: string) => boolean;
  close: () => void;
}) {
  const p = usePalette();
  const { library } = useSession();
  const [review, setReview] = useState<Suggestion>();
  const [value, set] = useState(memory?.text ?? '');
  const [choice, pick] = useState<Category[]>();
  const today = useToday();
  const anchor =
    memory && !memory.sample ? (memory.event?.reference?.day ?? memory.created?.day) : today;
  const originalOverride =
    memory?.event?.basis === 'manual' || memory?.event === null ? memory.event : undefined;
  const [event, changeEvent] = useState<EventDate | null | undefined>(originalOverride);
  const automatic = useMemo(() => {
    const event = interpretNote(value, anchor);
    return event && memory?.event?.reference
      ? { ...event, reference: memory.event.reference }
      : event;
  }, [value, anchor, memory]);
  const selected = choice ?? (memory ? categoriesOf(memory) : [classify(value)]);
  const category = selected[0]!;
  const [leaving, setLeaving] = useState(false);
  const dirty =
    value !== (memory?.text ?? '') ||
    (choice !== undefined && (!memory || choice.join() !== categoriesOf(memory).join())) ||
    event !== originalOverride;
  const disablePrevention = usePreventRemove(dirty && !leaving, ({ repeat }) => {
    Alert.alert('Discard changes?', 'Your edits haven’t been saved.', [
      { text: 'Keep editing', style: 'cancel' },
      {
        text: 'Discard',
        style: 'destructive',
        onPress: () => {
          setLeaving(true);
          repeat();
        },
      },
    ]);
  });
  function finish(success: boolean) {
    if (!success) return;
    setLeaving(true);
    disablePrevention();
    close();
  }
  const done = () => {
    const plan = !memory ? suggest(library.memories, value, category) : undefined;
    if (plan) {
      Keyboard.dismiss();
      setReview({ ...plan, chosen: selected, event });
      return;
    }
    const date = Date.now();
    finish(
      save(
        withCategories<Memory>(
          {
            ...memory,
            id: memory?.id ?? String(date),
            text: value.trim(),
            category,
            date: memory?.date ?? date,
            ...(memory ? { edited: stamp(date) } : { created: stamp(date) }),
            ...(memory?.sample ? { sample: false } : {}),
            event:
              event === undefined
                ? memory && !memory.sample
                  ? automatic
                  : interpretNote(value.trim(), localDay(date))
                : event,
          },
          selected,
        ),
      ),
    );
  };
  return (
    <Sheet title={memory ? 'Memory' : 'Add a memory'} close={close}>
      {review && (
        <Review
          plan={review}
          chat={chatId}
          cancel={() => setReview(undefined)}
          saved={() => {
            setReview(undefined);
            finish(true);
          }}
        />
      )}
      {memory && (
        <Txt size={14} color={p.muted}>
          {memory.sample
            ? 'Sample · Save changes to make it yours.'
            : (memory.created
                ? 'Saved ' +
                  formatStamp(memory.created) +
                  (memory.created.zone ? ' · ' + memory.created.zone : ' · Original zone unknown')
                : 'Created on an unknown date · Last known save ' +
                  formatStamp({ at: memory.date })) +
              (memory.edited ? '\nEdited ' + formatStamp(memory.edited) : '')}
        </Txt>
      )}
      <Glass style={{ padding: 18 }}>
        <TextInput
          accessibilityLabel="Memory text"
          importantForAutofill="no"
          autoCorrect={false}
          spellCheck={false}
          autoComplete="off"
          autoFocus={!memory}
          placeholder="Something worth remembering…"
          placeholderTextColor={p.muted}
          {...inputColors(p)}
          style={[
            s.field,
            {
              fontSize: 18,
              lineHeight: 27,
              minHeight: 126,
              color: p.ink,
              textAlignVertical: 'top',
            },
          ]}
          value={value}
          onChangeText={set}
          multiline
          maxLength={1500}
        />
      </Glass>
      <EventControl value={event} change={changeEvent} automatic={automatic} />
      {event === undefined && !automatic && readDate(value, anchor).kind === 'ambiguous' && (
        <Txt size={14} color={p.muted}>
          Which date did you mean? Set the day above or leave it unknown.
        </Txt>
      )}
      <View style={{ gap: 8 }}>
        <Txt weight={700}>Categories</Txt>
        <Txt color={p.muted} size={14}>
          Choose one or more.
        </Txt>
        <CategoryChips selected={selected} onChange={pick} />
      </View>
      <Primary
        label={memory ? 'Save changes' : 'Save memory'}
        press={done}
        disabled={!value.trim()}
      />
      {memory && (
        <Tap
          style={[s.center, { minHeight: 48 }]}
          onPress={() => confirmDelete(() => finish(erase(memory.id)))}
        >
          <Txt color={p.danger} weight={600}>
            Delete memory
          </Txt>
        </Tap>
      )}
    </Sheet>
  );
}
