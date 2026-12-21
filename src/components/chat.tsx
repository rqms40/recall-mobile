import { useState, useRef, useEffect, useMemo, useCallback, useSyncExternalStore } from 'react';
import {
  Alert,
  AppState,
  Keyboard,
  ScrollView,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import {
  ArrowDownToLine,
  ArrowUp,
  Plus,
  Bookmark,
  Search,
  History,
  SquarePen,
  X,
  MessageCircle,
  CalendarDays,
  Pencil,
  Mic,
  Headphones,
  KeyboardOff,
} from 'lucide-react-native';
import Animated, { useAnimatedStyle, withTiming } from 'react-native-reanimated';
import { Circle, Glass, Tap, Txt, usePalette, s, inputColors } from './glass';
import { useVoice } from '../voice/use-voice';
import { spokenAction } from '../voice/interaction';
import { message } from '../domain/intent';
import { VoiceStrip } from './voice-strip';
import { Screen } from './screen';
import { chatVisit } from '../domain/chat-visit';
import { useChatExit } from './chat-exit';
import { useLaunched } from './launch';
import { scopeOf } from '../domain/scope';
import { useFocusEffect } from 'expo-router';
import {
  loadMessage,
  chatExchange,
  commitProposal,
  decide,
  type Proposal,
} from '../domain/conversation';
import { beginComposer, actionFor, switchMode, type Control } from '../domain/composer';
import { ChatReadiness, ModeButton, ModeMenu, ChatWelcome } from './composer-modes';
import { compactComposer, draftHeight, inlineReadiness, modeMenuBottom } from './composer-layout';
import { ConfirmSave, type SaveRequest } from './confirm-save';
import { ReportReply } from './report-reply';
import type { ModelKind } from '../ai/provider';
import { useChatProvider } from '../ai/use-chat-provider';
import { fitsChat } from '../ai/dialogue';
import type { useAssistant } from '../ai/use-assistant';
import { ProposalView } from './proposal';
import { useSession } from '../storage/context';
import { ScopeBar, ScopedWelcome } from './scope';
import { Welcome } from './welcome';
import { Conversation, type JumpAction } from './conversation';
import { useDeleteMemory, useHistoryActions } from './feedback';
import { colors, motion, shadow } from './tokens';
import { Review } from './review';
import { suggest, type Suggestion } from '../domain/review';
import { CategoryChips } from './category-chips';
import { fact, factTitle } from '../domain/facts';
import { classify, saveCategorized, type Category, type Memory, type Turn } from '../domain/memory';
import { reaction, type Pose, type Cue } from '../domain/companion';

// Reserve two bordered circles even when Jump to latest is hidden.
const headerGap = 6;
const headerActions = { gap: headerGap, minWidth: 2 * (s.round.width + 2) + headerGap };

type Props = ReturnType<typeof useAssistant> & {
  title?: string;
  history: () => void;
  start: () => void;
  chatId: string;

  memories: Memory[];
  turns: Turn[];
  open: (memory: Memory) => void;
  create: () => void;
};

function useReaction(count: number, last?: Turn, pending?: string) {
  const [pose, set] = useState<Pose>(last ? 'idle' : 'greeting');
  const launched = useLaunched();
  const previous = useRef(count);
  const waiting = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (!launched) return;
    const cues: Cue[] = !last
      ? [['greeting', 1700]]
      : pending === last.id
        ? []
        : waiting.current === last.id
          ? reaction(last).filter(([state]) => state !== 'thinking')
          : count > previous.current
            ? reaction(last)
            : [];
    waiting.current = pending;
    previous.current = count;
    let timer: ReturnType<typeof setTimeout>;
    function advance() {
      const cue = cues.shift();
      set(cue?.[0] ?? 'idle');
      if (cue) timer = setTimeout(advance, cue[1]);
    }
    advance();
    return () => clearTimeout(timer);
  }, [count, last, pending, launched]);
  return pose;
}
export function Chat({
  title,
  history,
  start,
  chatId,
  memories,
  turns,
  open,
  create,
  submitText,
  submitChat,
  retry,
  progress,
  pending,
  stop,
}: Props) {
  const p = usePalette();
  const { library, search, commit } = useSession();
  const scope = scopeOf(library, chatId);
  const { show, toast, erase, copy, clear } = useHistoryActions();
  const deleteOriginal = useDeleteMemory();
  const { fontScale } = useWindowDimensions();
  const input = useRef<React.ComponentRef<typeof TextInput>>(null);
  const [value, setValue] = useState('');
  const voice = useVoice(value, setValue, show, pending);
  const stopVoice = voice.stop;
  const [focused, focus] = useState(false);
  const [keyboardVisible, setKeyboardVisible] = useState(() => Keyboard.isVisible());
  const [menuOpen, setMenuOpen] = useState(false);
  const closeMenu = useCallback(() => setMenuOpen(false), []);
  const [composerHeight, setComposerHeight] = useState(0);
  const [actionHeight, setActionHeight] = useState(48);
  // Measure outside the header so hiding it cannot change its own breakpoint.
  const [viewport, setViewport] = useState(0);
  const [body, setBody] = useState(0);
  const [tools, setTools] = useState(0);
  const [cue, setCue] = useState(0);
  const [jump, setJump] = useState<JumpAction>();
  const compact = compactComposer(viewport, keyboardVisible, voice.active);
  useEffect(() => {
    const shown = Keyboard.addListener('keyboardDidShow', () => setKeyboardVisible(true));
    const hidden = Keyboard.addListener('keyboardDidHide', () => {
      setKeyboardVisible(false);
      setMenuOpen(false);
    });
    return () => {
      shown.remove();
      hidden.remove();
    };
  }, []);
  const [review, setReview] = useState<Suggestion>();
  const trimmed = value.trim();
  const hasText = !!trimmed;
  const [draft, setDraft] = useState<Proposal>();
  const proposal =
    draft && memories.find((m) => m.id === draft.original.id) === draft.original
      ? draft
      : undefined;
  const [control, setControl] = useState(() => beginComposer(library.preferences?.compose));
  const visit = useSyncExternalStore(chatVisit.subscribe, chatVisit.snapshot);
  const [grant, rememberGrant] = useState<symbol>();
  const access = control.access && grant === visit;
  const [confirmation, confirm] = useState<SaveRequest>();
  const [reporting, showReport] = useState<ModelKind>();
  const saveNext = control.saving;
  const ai = control.mode === 'ai' && !saveNext;
  const last = turns.at(-1);
  const status = useChatProvider(
    library.preferences,
    ai,
    trimmed || (last?.dialogue && last.question) || '',
    !!pending,
  );
  const [chosen, setChosen] = useState<Category[]>();
  const selected = chosen ?? [classify(trimmed)];
  const next = actionFor(control, trimmed);
  const action = next.kind;
  const tooLong = ai && action === 'dialogue' && !fitsChat(trimmed);
  const enabled =
    !voice.listening &&
    hasText &&
    (!!proposal || action !== 'dialogue' || (!!status.provider && !tooLong && !pending));
  const spoken = voice.dictated && spokenAction(control, trimmed, !!proposal);
  const reviewSave =
    action === 'review' || spoken === 'confirm' || (saveNext && control.mode === 'ai');
  const buttonLabel = proposal ? 'Send reply' : reviewSave ? 'Review save' : next.label;
  const detail = useMemo(() => (action === 'save' ? fact(trimmed) : undefined), [action, trimmed]);
  const revoke = useCallback(() => {
    setMenuOpen(false);
    setControl((old) => (old.access ? { ...old, access: false } : old));
    setDraft(undefined);
    confirm(undefined);
    showReport(undefined);
  }, []);
  useChatExit(revoke);
  useFocusEffect(
    useCallback(() => {
      const listener = AppState.addEventListener('change', (mode) => {
        if (mode !== 'active') revoke();
      });
      return () => {
        listener.remove();
        revoke();
      };
    }, [revoke]),
  );
  const interrupt = useCallback(() => {
    stopVoice();
    stop();
  }, [stopVoice, stop]);
  const report = useCallback(
    (provider: ModelKind) => {
      Keyboard.dismiss();
      interrupt();
      showReport(provider);
    },
    [interrupt],
  );
  function pauseVoiceInput() {
    voice.pauseForInput();
    if (voice.active && pending) stop();
  }
  function openMenu() {
    // Stop voice work before covering the microphone and review controls.
    // Merely inspecting the choices must leave a typed reply running.
    pauseVoiceInput();
    setMenuOpen(true);
  }
  function selectMode(choice: Control) {
    const next = switchMode(control, choice);
    if (
      next.mode !== control.mode &&
      !commit((state) => ({ ...state, preferences: { ...state.preferences, compose: next.mode } }))
    )
      return;
    interrupt();
    setDraft(undefined);
    setControl(next);
    setChosen(undefined);
  }
  function changeAccess(access: boolean) {
    interrupt();
    rememberGrant(access ? visit : undefined);
    setControl((old) => ({ ...old, access }));
  }
  function confirmSave(text: string, categories: Category[]) {
    if (!commit((state) => saveCategorized(state, text, chatId, categories))) return false;
    confirm(undefined);
    finish();
    return true;
  }
  const retryLast = useCallback(
    (turn: Turn) => {
      if (turn.method === 'search' && ai && !access) {
        show('Turn on Use saved memories or choose Ask to retry.');
        return;
      }
      if (turn.method === 'dialogue' && !ai) {
        show('Choose AI Chat to retry this reply.');
        return;
      }
      stopVoice();
      if (!retry(turn.id, status.provider)) show('Check AI setup and try again.');
    },
    [ai, access, retry, status.provider, show, stopVoice],
  );
  const reactionPose = useReaction(turns.length, last, pending);
  const pose =
    voice.state.phase === 'speaking'
      ? 'chatting'
      : voice.listening || (focused && (hasText || keyboardVisible))
        ? 'listening'
        : pending
          ? 'thinking'
          : reactionPose;
  const button = useAnimatedStyle(() => ({
    ...(p.motion
      ? {
          backgroundColor: withTiming(enabled ? colors.royal : '#6789CA', {
            duration: motion.quick,
          }),
          transform: [{ scale: withTiming(enabled ? 1 : 0.92, { duration: motion.quick }) }],
        }
      : { backgroundColor: enabled ? colors.royal : '#6789CA' }),
  }));
  function finish(result?: string | boolean) {
    voice.sent(typeof result === 'string' ? result : undefined);
    focus(false);
    setValue('');
    setControl((old) => (old.saving ? { ...old, saving: false } : old));
    setChosen(undefined);
    Keyboard.dismiss();
  }
  function answer(text: string) {
    if (!proposal) return;
    const { choice, extra } = decide(text);
    if (
      choice === 'unclear' ||
      (extra && proposal.action !== 'append') ||
      (choice === 'separate' && !proposal.text)
    ) {
      show('Choose one of the options or cancel to start a new topic.');
      return;
    }
    if (choice === 'decline') {
      setDraft(undefined);
      finish();
      show('Kept the original');
      return;
    }
    if (proposal.action === 'remove') {
      if (
        !deleteOriginal(
          proposal.original.id,
          (state) => commitProposal(state, proposal, text) !== state,
        )
      ) {
        show('Nothing changed. Check the original and try again.');
      }
      setDraft(undefined);
      finish();
      return;
    }
    let applied = false;
    const saved = commit((state) => {
      const next = commitProposal(state, proposal, text);
      applied = next !== state;
      return next;
    });
    if (!saved) return;
    if (!applied) show('Nothing changed. Check the original and try again.');
    setDraft(undefined);
    finish();
  }
  function send() {
    if (!enabled || spoken === 'blocked') {
      voice.loop.edit();
      return;
    }
    voice.hold();
    clear();
    if (proposal) {
      answer(trimmed);
      return;
    }
    if (reviewSave) {
      stop();
      Keyboard.dismiss();
      const body = !saveNext && control.mode === 'auto' ? message(trimmed).text : next.text;
      confirm({ text: body, categories: saveNext ? selected : [classify(body)] });
      return;
    }
    if (action === 'dialogue') {
      const id =
        status.provider && submitChat(trimmed, access && chatVisit.valid(visit), status.provider);
      if (id) finish(id);
      return;
    }
    if (!saveNext && control.mode === 'ask') {
      const id = submitText(trimmed, 'ask');
      if (id) finish(id);
      return;
    }
    if (saveNext) {
      stop();
      const review = suggest(memories, trimmed, selected[0]);
      if (review) {
        Keyboard.dismiss();
        setReview({ ...review, chosen: selected });
      } else if (commit((state) => saveCategorized(state, trimmed, chatId, selected))) finish();
      return;
    }
    const plan = loadMessage(library, trimmed, chatId, search);
    stop();
    if (plan.kind === 'review') {
      focus(false);
      Keyboard.dismiss();
      setReview(plan.review);
      return;
    }
    if (plan.kind === 'proposal') {
      setDraft(plan);
      finish();
    } else if (plan.kind === 'chat' && plan.method !== 'social') {
      let id: string | undefined;
      if (
        commit((state) => {
          const updated = chatExchange(state, plan);
          id = updated.turns.at(-1)?.id;
          return updated;
        })
      )
        finish(id);
    } else {
      const id = submitText(plan.text, plan.kind === 'chat' ? 'social' : plan.kind);
      if (id) finish(id);
    }
  }
  function fresh() {
    stopVoice();
    if (!value.trim()) return start();
    if (!last) return clearDraft();
    Alert.alert('Start a new chat?', 'This will discard your unsent draft.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Start new chat', onPress: start },
    ]);
  }
  const draftCleared = useRef(false);
  function clearDraft() {
    const draft = value;
    const wasDictated = voice.dictated;
    voice.hold();
    voice.flag(false);
    setValue('');
    draftCleared.current = true;
    show('Draft cleared', () => {
      if (!draftCleared.current) return false;
      voice.flag(wasDictated);
      setValue(draft);
      draftCleared.current = false;
      return true;
    });
  }
  const compose = useCallback(
    (text: string) => {
      if (draftCleared.current) clear();
      draftCleared.current = false;
      setValue((current) => (current.trim() ? current : text));
      input.current?.focus();
    },
    [clear],
  );
  function startHandsFree() {
    if (proposal || saveNext || hasText || pending || voice.listening) {
      show('Finish or clear your draft and any pending reply first.');
      return;
    }
    if (ai && !status.provider) {
      show('Choose Ask or set up AI Chat first.');
      return;
    }
    stopVoice();
    Keyboard.dismiss();
    const mode = ai ? 'AI Chat' : control.mode === 'ask' ? 'Ask' : 'Auto';
    const timing = p.reader
      ? 'Review each transcript and tap Send.'
      : 'Transcripts send after five seconds. Tap Edit to correct one.';
    const accessNotice =
      ai && !access ? 'Saved memories are off.' : 'Questions can search this chat’s memory scope.';
    Alert.alert(
      'Start hands-free?',
      mode +
        ' · ' +
        accessNotice +
        ' ' +
        timing +
        ' Replies play aloud, then the microphone listens again. Memory changes need your confirmation.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Start',
          onPress: () => {
            if (!chatVisit.valid(visit)) return;
            clear();
            draftCleared.current = false;
            voice.handsFree();
          },
        },
      ],
    );
  }
  function change(text: string) {
    voice.loop.edit();
    // Replacing a selection can momentarily empty the field. Keep the
    // review and playback rules for the replacement in this voice turn.
    if (!text.trim() || voice.loop.reviewing()) voice.flag(!!text.trim());
    if (draftCleared.current) clear();
    draftCleared.current = false;
    setValue(text);
  }
  const bottomGap = keyboardVisible ? 6 : 12;
  const showCue = hasText || saveNext || (focused && keyboardVisible && !ai);
  const jumpButton = jump && (
    <Circle icon={ArrowDownToLine} label="Jump to latest" press={jump.press} />
  );
  const hideKeyboard = compact && (
    <Tap style={s.round} accessibilityLabel="Hide keyboard" onPress={Keyboard.dismiss}>
      <KeyboardOff color={p.accent} size={22} />
    </Tap>
  );
  const CueIcon =
    action === 'ask'
      ? Search
      : action === 'recap'
        ? CalendarDays
        : action === 'save'
          ? Bookmark
          : action === 'correct' || action === 'remove'
            ? Pencil
            : MessageCircle;
  return (
    <Screen
      title={voice.active ? 'Hands-free' : (title ?? 'Recall')}
      onViewport={setViewport}
      overlay={
        menuOpen &&
        !proposal && (
          <ModeMenu
            state={control}
            select={selectMode}
            close={closeMenu}
            bottom={modeMenuBottom(viewport, composerHeight, bottomGap, actionHeight)}
          />
        )
      }
      hideHeader={compact}
      hero={!last}
      left={
        <View style={[s.row, voice.active ? { gap: headerGap } : headerActions]}>
          <Circle
            icon={History}
            label="Chat history"
            press={() => {
              stopVoice();
              history();
            }}
          />
          {jumpButton}
        </View>
      }
      right={
        voice.active ? (
          <Tap
            style={[s.row, { minHeight: 48, gap: 5 }]}
            accessibilityLabel="Exit hands-free"
            onPress={() => {
              interrupt();
              revoke();
            }}
          >
            <X size={19} color={p.accent} />
            <Txt weight={700} color={p.accent} size={15}>
              Exit
            </Txt>
          </Tap>
        ) : (
          <View style={[s.row, headerActions, { justifyContent: 'flex-end' }]}>
            <Circle icon={Headphones} label="Start hands-free" press={startHandsFree} />
            <Circle icon={SquarePen} label="New chat" press={fresh} />
          </View>
        )
      }
    >
      {/* A one-shot Save is independent of search filters. Restore the bar on cancel,
          keyboard dismissal or return to search without changing the selection. */}
      {scope && !(compact && saveNext) && (
        <ScopeBar compact={compact} query={scope} stop={interrupt} />
      )}
      <View style={s.grow} onLayout={(e) => setBody(e.nativeEvent.layout.height)}>
        {reporting && <ReportReply provider={reporting} close={() => showReport(undefined)} />}
        {confirmation && (
          <ConfirmSave
            request={confirmation}
            confirm={confirmSave}
            decline={() => {
              confirm(undefined);
              show('Nothing saved');
            }}
          />
        )}
        {review && (
          <Review
            plan={review}
            chat={chatId}
            cancel={() => setReview(undefined)}
            saved={() => {
              setReview(undefined);
              finish();
            }}
          />
        )}

        {proposal ? (
          <ProposalView plan={proposal} answer={answer} />
        ) : last ? (
          <Conversation
            turns={turns}
            onJump={setJump}
            read={voice.listening || voice.active ? undefined : voice.read}
            spoken={voice.state.phase === 'done' ? voice.state.target?.turn.id : undefined}
            memories={memories}
            pose={
              voice.active || (voice.state.target && voice.state.phase !== 'done')
                ? undefined
                : pose
            }
            open={open}
            pending={pending}
            progress={progress}
            retry={retryLast}
            copy={copy}
            report={report}
            erase={erase}
            compose={
              !voice.active &&
              !voice.listening &&
              !hasText &&
              !keyboardVisible &&
              (!ai || access) &&
              !saveNext
                ? compose
                : undefined
            }
            stop={interrupt}
          />
        ) : voice.active ? (
          <View style={[s.grow, s.center, s.pad, { gap: 6, overflow: 'hidden' }]}>
            <Txt weight={700} size={22}>
              {voice.listening ? 'Speak when ready' : 'Hands-free'}
            </Txt>
            <Txt color={p.muted} size={15} style={{ textAlign: 'center' }}>
              Edit the transcript before it sends. Interrupt to pause, or Exit to end.
            </Txt>
          </View>
        ) : ai || (scope && keyboardVisible) ? (
          <ChatWelcome pose={pose} compact={keyboardVisible} />
        ) : scope ? (
          <ScopedWelcome query={scope} pose={pose} compose={compose} />
        ) : (
          <Welcome
            memories={memories}
            typing={
              (keyboardVisible && focused) ||
              voice.listening ||
              voice.state.phase === 'error' ||
              voice.dictated
            }
            submitText={(text, action) => {
              if (voice.listening) return false;
              if (saveNext) {
                compose(text);
                return true;
              }
              if (!submitText(text, action, true)) return false;
              clear();
              draftCleared.current = false;
              focus(false);
              Keyboard.dismiss();
              return true;
            }}
            compose={compose}
            pose={pose}
          />
        )}
        <View style={{ flexShrink: 1, paddingTop: 4, paddingBottom: bottomGap }}>
          <ScrollView
            style={{ flexGrow: 0, flexShrink: 1 }}
            keyboardShouldPersistTaps="handled"
            alwaysBounceVertical={false}
            overScrollMode="never"
            onContentSizeChange={(_, height) => setTools(height)}
          >
            {toast}
            <View style={{ paddingHorizontal: 16 }}>
              <VoiceStrip
                voice={voice}
                draft={value}
                send={send}
                edit={() => {
                  voice.loop.edit();
                  input.current?.focus();
                }}
                interrupt={() => {
                  voice.hold();
                  stop();
                }}
              />
              {!proposal && ai && (
                <ChatReadiness
                  access={access}
                  change={changeAccess}
                  status={status}
                  inline={inlineReadiness(body, fontScale, keyboardVisible)}
                />
              )}
              {saveNext && !proposal && <CategoryChips selected={selected} onChange={setChosen} />}
            </View>
          </ScrollView>
          <View
            style={{ paddingHorizontal: 16 }}
            onLayout={(e) => setCue(e.nativeEvent.layout.height)}
          >
            {compact && !showCue && (
              <View style={s.row}>
                {hideKeyboard}
                {jumpButton}
              </View>
            )}
            {showCue && (
              <View
                style={[
                  s.row,
                  { minHeight: 48, paddingLeft: compact ? 0 : 12, gap: compact ? 2 : 7 },
                ]}
              >
                {compact ? hideKeyboard : <CueIcon size={16} color={p.accent} />}
                {compact && jumpButton}
                <Txt
                  accessibilityLiveRegion="polite"
                  weight={600}
                  color={p.accent}
                  size={13}
                  numberOfLines={2}
                  style={s.grow}
                >
                  {proposal
                    ? 'Reply to the proposed change'
                    : spoken === 'confirm'
                      ? 'Check transcript and review save'
                      : voice.dictated
                        ? 'Check transcript · ' + buttonLabel
                        : saveNext
                          ? control.mode === 'ai'
                            ? 'Review this memory first'
                            : 'Save this message once'
                          : action === 'review'
                            ? 'Review before saving'
                            : ai
                              ? tooLong
                                ? 'Shorten this message for the local model'
                                : !status.provider
                                  ? 'Set up AI or choose Ask'
                                  : pending
                                    ? 'Wait for the reply or tap Stop'
                                    : 'Chat only · no automatic saves'
                              : !enabled
                                ? 'Ask a question or share a detail'
                                : action === 'ask'
                                  ? 'Search your memories'
                                  : detail
                                    ? 'Save · ' + factTitle(detail)
                                    : action === 'social'
                                      ? 'Chat only'
                                      : action === 'clarify'
                                        ? 'Chat · no memory will be saved'
                                        : buttonLabel}
                </Txt>
                {hasText && (
                  <Tap onPress={clearDraft} style={s.round} accessibilityLabel="Clear draft">
                    <X color={p.muted} size={18} />
                  </Tap>
                )}
              </View>
            )}
          </View>
          <View onLayout={(e) => setComposerHeight(e.nativeEvent.layout.height)}>
            <Glass
              control
              r={27}
              style={{
                marginHorizontal: 16,
                padding: 7,
                boxShadow: shadow.floating,
                borderColor: focused ? p.accent : p.edge,
              }}
            >
              <TextInput
                ref={input}
                editable={!voice.listening}
                style={[
                  s.field,
                  {
                    color: p.ink,
                    minHeight: 48,
                    maxHeight: draftHeight(
                      body,
                      tools,
                      cue,
                      fontScale,
                      keyboardVisible,
                      actionHeight,
                    ),
                    paddingVertical: 10,
                    paddingHorizontal: 13,
                    textAlignVertical: 'center',
                  },
                ]}
                placeholder={
                  proposal
                    ? 'Yes, no, or add a detail…'
                    : spoken === 'confirm'
                      ? 'Check transcript and review save'
                      : voice.dictated
                        ? 'Check transcript · ' + buttonLabel
                        : saveNext
                          ? 'Save a memory…'
                          : ai
                            ? 'Message Recall…'
                            : control.mode === 'ask'
                              ? 'Search memories…'
                              : 'Ask or remember…'
                }
                accessibilityLabel={proposal ? 'Reply to proposal' : 'Ask or remember'}
                placeholderTextColor={p.muted}
                {...inputColors(p)}
                onFocus={() => {
                  if (voice.active) pauseVoiceInput();
                  focus(true);
                }}
                onBlur={() => focus(false)}
                value={value}
                onChangeText={change}
                multiline
                maxLength={1500}
                importantForAutofill="no"
                autoComplete="off"
                autoCorrect={false}
                spellCheck={false}
                returnKeyType="default"
                submitBehavior="newline"
              />
              <View
                style={[s.row, { gap: 2 }]}
                onLayout={(e) => setActionHeight(e.nativeEvent.layout.height)}
              >
                <Tap
                  style={s.round}
                  onPress={() => {
                    stopVoice();
                    create();
                  }}
                  accessibilityLabel="Add memory"
                >
                  <View
                    style={[
                      s.center,
                      { backgroundColor: p.tint, width: 38, height: 38, borderRadius: 19 },
                    ]}
                  >
                    <Plus color={p.accent} size={25} />
                  </View>
                </Tap>
                {!proposal && <ModeButton state={control} expanded={menuOpen} open={openMenu} />}
                <View style={s.grow} />
                {!proposal && !voice.active && !pending && !voice.listening && (
                  <Tap
                    style={s.round}
                    accessibilityLabel="Dictate"
                    accessibilityHint="Adds text for you to review before sending."
                    onPress={() => {
                      clear();
                      draftCleared.current = false;
                      voice.dictate();
                    }}
                  >
                    <Mic color={p.accent} size={22} />
                  </Tap>
                )}
                <Tap
                  disabled={!enabled}
                  accessibilityLabel={hasText ? buttonLabel : 'Send message'}
                  accessibilityState={{ disabled: !enabled }}
                  onPress={send}
                >
                  <Animated.View style={[s.round, button]}>
                    <ArrowUp color="white" size={24} strokeWidth={2.5} />
                  </Animated.View>
                </Tap>
              </View>
            </Glass>
          </View>
        </View>
      </View>
    </Screen>
  );
}
