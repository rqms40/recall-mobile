import { useCallback, useState, useSyncExternalStore } from 'react';
import { AppState, Platform, Switch, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { Check, ChevronDown, ChevronUp, Volume2, Square } from 'lucide-react-native';
import { Sheet } from '../src/components/memories';
import { Glass, Tap, Txt, s, usePalette } from '../src/components/glass';
import { useSession } from '../src/storage/context';
import { deviceLocale } from '../src/ai/system';
import { VoiceSession, voiceFailures } from '../src/voice/session';
import { localVoice } from '../src/voice/native';
import {
  availableVoices,
  chooseVoice,
  inputLanguage,
  type InstalledVoice,
} from '../src/voice/output';
import {
  voiceDefaults,
  rates,
  languages,
  type VoicePreferences,
  type SpeechLanguage,
} from '../src/voice/preferences';

const languageNames = {
  auto: 'Automatic',
  english: 'English',
  filipino: 'Filipino',
  mixed: 'Taglish',
};

function Option({
  title,
  selected,
  choose,
}: {
  title: string;
  selected: boolean;
  choose: () => void;
}) {
  const p = usePalette();
  return (
    <Tap
      accessibilityRole="radio"
      accessibilityState={{ checked: selected }}
      onPress={choose}
      style={[
        s.row,
        {
          minHeight: 48,
          paddingHorizontal: 14,
          paddingVertical: 9,
          backgroundColor: selected ? p.tint : undefined,
        },
      ]}
    >
      <Txt weight={selected ? 700 : 600} color={selected ? p.accent : p.ink} style={s.grow}>
        {title}
      </Txt>
      {selected && <Check color={p.accent} size={20} />}
    </Tap>
  );
}

function VoiceChoice({
  language,
  voices,
  selected,
  choose,
  preview,
  playing,
}: {
  preview: (voice: string) => void;
  playing: boolean;
  language: SpeechLanguage;
  voices?: InstalledVoice[];
  selected?: string;
  choose: (voice?: string) => void;
}) {
  const [expanded, expand] = useState(false);
  const p = usePalette();
  const matches = availableVoices(voices ?? [], language);
  const current = chooseVoice(matches, language, selected, deviceLocale());
  const label = language === 'en' ? 'English' : 'Filipino and Taglish';
  function describe(v: InstalledVoice) {
    if (Platform.OS !== 'android' || v.label !== v.id) return v.label + ' · ' + v.language;
    const locale = v.language.replace('_', '-');
    const group = matches.filter((other) => other.language === v.language);
    const number = group.findIndex((other) => other.id === v.id) + 1;
    return locale + ' · Voice ' + number + (v.preferred ? ' · Device default' : '');
  }
  const Icon = expanded ? ChevronUp : ChevronDown;
  const adjustable = !!voices && (!!selected || !!matches.length);
  return (
    <Glass style={{ overflow: 'hidden' }}>
      <View style={[s.row, { gap: 0, paddingRight: 8 }]}>
        <Tap
          disabled={!adjustable}
          accessibilityState={{ expanded, disabled: !adjustable }}
          onPress={() => expand(!expanded)}
          style={[s.row, s.grow, { padding: 16 }]}
        >
          <View style={[s.grow, { gap: 4 }]}>
            <Txt weight={700}>{label}</Txt>
            <Txt color={p.muted} size={14}>
              {!voices
                ? 'Checking installed voices…'
                : current
                  ? describe(current)
                  : selected
                    ? 'Your selected voice is missing. Choose another offline voice.'
                    : 'No offline voice installed. Check speech settings on this device.'}
            </Txt>
          </View>
          {adjustable && <Icon color={p.accent} size={20} />}
        </Tap>
        {current && (
          <Tap
            style={[s.round, { backgroundColor: p.tint }]}
            accessibilityLabel={playing ? 'Stop preview' : 'Preview ' + label + ' voice'}
            onPress={() => preview(current.id)}
          >
            {playing ? (
              <Square size={17} color={p.accent} fill={p.accent} />
            ) : (
              <Volume2 size={20} color={p.accent} />
            )}
          </Tap>
        )}
      </View>
      {expanded && (
        <>
          <Option title="Automatic voice" selected={!selected} choose={() => choose()} />
          {matches.map((v) => (
            <Option
              key={v.id}
              title={describe(v)}
              selected={v.id === selected}
              choose={() => choose(v.id)}
            />
          ))}
        </>
      )}
    </Glass>
  );
}

export default function VoiceSettings() {
  const p = usePalette();
  const { library, commit } = useSession();
  const prefs = library.preferences?.voice ?? voiceDefaults;
  const [session] = useState(() => new VoiceSession(localVoice));
  const status = useSyncExternalStore(session.subscribe, session.snapshot);
  const [previewLanguage, setPreviewLanguage] = useState<SpeechLanguage>();
  const [voices, setVoices] = useState<InstalledVoice[]>();
  useFocusEffect(
    useCallback(() => {
      let active = true;
      const disconnect = session.connect();
      const background = AppState.addEventListener('change', (state) => {
        if (state !== 'active') session.stop();
      });
      function load() {
        void (localVoice?.voices() ?? Promise.resolve([]))
          .catch(() => [])
          .then((list) => {
            if (active) setVoices(list);
          });
      }
      load();
      return () => {
        active = false;
        background.remove();
        disconnect();
      };
    }, [session]),
  );
  function change(patch: Partial<VoicePreferences>) {
    session.stop();
    commit((data) => ({
      ...data,
      preferences: {
        ...data.preferences,
        voice: { ...(data.preferences?.voice ?? voiceDefaults), ...patch },
      },
    }));
  }
  return (
    <Sheet
      title="Voice"
      close={() => (router.canGoBack() ? router.back() : router.replace('/settings'))}
    >
      <Glass style={{ padding: 16, gap: 12 }}>
        <View style={s.row}>
          <Txt style={s.grow} weight={700}>
            Play replies to voice questions
          </Txt>
          <Switch
            style={s.switch}
            accessibilityLabel="Play replies to voice questions"
            value={prefs.autoplay}
            trackColor={p.switchTrack}
            thumbColor="#FFFFFF"
            onValueChange={(autoplay) => change({ autoplay })}
          />
        </View>
        <Txt size={14} color={p.muted}>
          Read replies aloud after you send a dictated question. Hands-free always reads replies
          aloud.
        </Txt>
      </Glass>
      <Txt accessibilityRole="header" weight={700}>
        Language
      </Txt>
      <Glass style={{ overflow: 'hidden' }}>
        {languages.map((language) => (
          <Option
            key={language}
            title={languageNames[language]}
            selected={prefs.language === language}
            choose={() => change({ language })}
          />
        ))}
      </Glass>
      <Txt color={p.muted} size={14}>
        Dictation uses {inputLanguage(prefs.language, deviceLocale())}. Automatic chooses a voice
        from the reply. Taglish uses Filipino speech and may miss English words.
      </Txt>
      <Txt accessibilityRole="header" weight={700}>
        Speaking rate
      </Txt>
      <Glass style={[s.row, { overflow: 'hidden', gap: 0, flexWrap: 'wrap' }]}>
        {rates.map((rate) => (
          <View key={rate} style={{ flexGrow: 1, flexBasis: 96 }}>
            <Option
              title={rate + '×'}
              selected={prefs.rate === rate}
              choose={() => change({ rate })}
            />
          </View>
        ))}
      </Glass>
      <Txt accessibilityRole="header" weight={700}>
        Offline voices
      </Txt>
      {(['en', 'fil'] as const).map((key) => (
        <VoiceChoice
          key={key}
          voices={voices}
          language={key}
          selected={prefs[key]}
          playing={previewLanguage === key && !!status.id}
          preview={(id) => {
            if (previewLanguage === key && status.id) {
              session.stop();
              return;
            }
            setPreviewLanguage(key);
            void session.preview(key, id, prefs.rate);
          }}
          choose={(value) => change({ [key]: value })}
        />
      ))}
      {status.phase === 'error' && (
        <Txt accessibilityRole="alert" color={p.danger} size={14}>
          {voiceFailures[status.reason ?? 'unavailable']}
        </Txt>
      )}
      <Txt color={p.muted} size={14}>
        {Platform.OS === 'android'
          ? 'Tap the speaker to try an installed voice at your chosen speed. For more voices, download voice data in Android’s text-to-speech settings. Use an offline engine you trust. Resume may repeat part of a sentence. '
          : 'Choose an available system voice. Check that it works in airplane mode before relying on it. '}
        Dictate and Hands-free ask for microphone access when you start. Recall doesn’t keep audio
        recordings. Sent transcripts stay in chat.
      </Txt>
    </Sheet>
  );
}
