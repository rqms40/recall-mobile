import { useEffect, useEffectEvent, useState } from 'react';
import { router } from 'expo-router';
import { AppState, View } from 'react-native';
import { Mic, Pause, Play, Settings2, Square, Volume2, X, Pencil } from 'lucide-react-native';
import { s, Tap, Txt, usePalette } from './glass';
import { Mascot } from './mascot';
import { voiceFailures } from '../voice/session';
import type { useVoice } from '../voice/use-voice';

type Props = {
  voice: ReturnType<typeof useVoice>;
  draft: string;
  send: () => void;
  edit: () => void;
  interrupt: () => void;
};

function ReviewTimer({ voice, draft, send }: Pick<Props, 'voice' | 'draft' | 'send'>) {
  const { step, loop } = voice;
  const p = usePalette();
  const [now, clock] = useState(() => performance.now());
  const confirm = useEffectEvent(() => {
    if (step.phase !== 'review') return;
    if (AppState.currentState === 'active' && loop.due(step, draft)) send();
    else loop.edit();
  });
  useEffect(() => {
    if (step.phase !== 'review' || p.reader) return;
    const timer = setTimeout(
      () => confirm(),
      Math.max(0, Math.ceil(step.deadline - performance.now())) + 5,
    );
    const pulse = setInterval(() => clock(performance.now()), 250);
    return () => {
      clearInterval(pulse);
      clearTimeout(timer);
    };
  }, [step, p.reader]);
  if (step.phase !== 'review') return null;
  return (
    <Txt size={14} weight={700} accessibilityLiveRegion="none">
      {p.reader
        ? 'Review and tap Send'
        : 'Sending in ' + Math.max(1, Math.ceil((step.deadline - now) / 1000)) + 's'}
    </Txt>
  );
}
export function VoiceStrip({ voice, draft, edit, send, interrupt }: Props) {
  const p = usePalette();
  const { state, session, listening, stop, step, active } = voice;
  const { phase, reason } = state;
  if (!active && (phase === 'idle' || phase === 'done' || phase === 'review')) return null;
  const paused = phase === 'paused';
  const speaking = phase === 'speaking';
  const playing = speaking || paused || phase === 'preparing';
  const review = step.phase === 'review';
  const hold = step.phase === 'hold' || step.phase === 'editing';
  const notice =
    {
      idle: '',
      done: '',
      review: '',
      checking: 'Checking on-device speech…',
      permission: 'Waiting for permission…',
      starting: 'Starting microphone…',
      listening: 'Listening',
      finishing: 'Finishing dictation…',
      preparing: 'Preparing offline voice…',
      speaking: active ? 'Speaking' : 'Reading aloud',
      paused: 'Playback paused',
      error: voiceFailures[reason ?? 'unavailable'],
    }[phase] ||
    (step.phase === 'thinking'
      ? 'Thinking…'
      : step.phase === 'quiet'
        ? 'Listening again shortly'
        : hold && draft
          ? 'Review and send'
          : 'Ready');
  const Icon = listening ? Mic : Volume2;
  const Toggle = paused ? Play : Pause;
  const Stop = listening || phase === 'error' ? X : Square;
  const listeningNow = phase === 'listening';
  const microphone = listeningNow
    ? 'Mic on'
    : phase === 'starting' || phase === 'finishing'
      ? 'Microphone busy'
      : 'Mic off';
  return (
    <View
      style={[
        s.row,
        {
          marginBottom: 6,
          paddingHorizontal: 9,
          paddingVertical: 5,
          borderRadius: 16,
          backgroundColor: p.tint,
          gap: 4,
        },
      ]}
    >
      {active || playing ? (
        <Mascot
          size={48}
          state={
            speaking
              ? 'speaking'
              : listeningNow
                ? 'listening'
                : step.phase === 'thinking'
                  ? 'thinking'
                  : 'idle'
          }
          word={state.word}
        />
      ) : (
        phase !== 'error' && <Icon color={p.accent} size={19} />
      )}
      <View style={[s.grow, { paddingHorizontal: 5 }]}>
        {active && (
          <Txt color={p.accent} weight={700} size={12}>
            {microphone}
          </Txt>
        )}
        {review ? (
          <ReviewTimer voice={voice} draft={draft} send={send} />
        ) : (
          <Txt accessibilityLiveRegion="polite" weight={700} size={14}>
            {notice}
          </Txt>
        )}
        {listening && state.text && (
          <Txt size={14} color={p.muted} numberOfLines={2}>
            {state.text}
          </Txt>
        )}
      </View>
      {review && (
        <Tap style={s.round} accessibilityLabel="Edit transcript" onPress={edit}>
          <Pencil size={19} color={p.accent} />
        </Tap>
      )}
      {(speaking || paused) && (
        <Tap
          style={s.round}
          accessibilityLabel={paused ? 'Resume playback' : 'Pause playback'}
          onPress={paused ? session.resume : session.pause}
        >
          <Toggle size={20} color={p.accent} />
        </Tap>
      )}
      {listeningNow && (
        <Tap style={s.round} accessibilityLabel="Finish dictation" onPress={session.finish}>
          <Square color={p.accent} size={19} />
        </Tap>
      )}
      {phase === 'error' && (
        <Tap
          style={s.round}
          accessibilityLabel="Voice settings"
          onPress={() => {
            stop();
            router.push('/voice');
          }}
        >
          <Settings2 color={p.accent} size={21} />
        </Tap>
      )}
      {active ? (
        hold ? (
          !draft && (
            <Tap accessibilityLabel="Listen again" style={s.round} onPress={voice.handsFree}>
              <Mic color={p.accent} size={22} />
            </Tap>
          )
        ) : (
          <Tap
            style={[s.center, { paddingHorizontal: 5, minHeight: 48, maxWidth: '35%' }]}
            onPress={interrupt}
          >
            <Txt color={p.accent} size={14} weight={700}>
              Interrupt
            </Txt>
          </Tap>
        )
      ) : (
        <Tap
          style={s.round}
          accessibilityLabel={
            listening
              ? 'Cancel dictation'
              : phase === 'error'
                ? 'Dismiss voice message'
                : 'Stop playback'
          }
          onPress={stop}
        >
          <Stop size={20} color={p.accent} />
        </Tap>
      )}
    </View>
  );
}
