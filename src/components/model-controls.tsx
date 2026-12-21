import { useEffect, useState, useSyncExternalStore } from 'react';
import { Alert, AppState, Platform, View } from 'react-native';
import { Check, Download, Trash2, X } from 'lucide-react-native';
import { modes, needsSystemNotice, usesSystem, type Mode } from '../ai/mode';
import { modelFor, removeOne } from '../ai/local-model';
import { useSession } from '../storage/context';
import { type ModelStore, type DownloadChoice, type InstallationPhase } from '../ai/model-store';
import { system } from '../ai/system';
import { useStatus } from '../ai/use-status';
import { readinessLabel, type Readiness } from '../ai/provider';
import { Glass, Tap, Txt, s, usePalette } from './glass';

function description(status: InstallationPhase, device: Readiness, large: boolean) {
  const size = large ? '3.35 GB' : '491 MB';
  const free = large ? '6.9 GB' : '1.2 GB';
  switch (status.state) {
    case 'absent':
      return 'Optional · ' + size + ' · Allow ' + free + ' free space';
    case 'ready':
      return device === 'low-memory'
        ? 'Installed · ' + size
        : 'Installed · ' + size + ' · ' + readinessLabel(device);
    case 'checking':
    case 'verifying':
      return 'Verifying the file…';
    case 'downloading':
      return 'percent' in status
        ? 'Downloading · ' + status.percent + '%'
        : 'Downloading · ' + size + ' total';
    case 'cancelling':
      return 'Cancelling…';
    case 'removing':
      return 'Removing…';
    case 'error':
      return {
        storage: 'Free up at least ' + free + ' before downloading.',
        transfer: 'Download interrupted. Check your connection and available space.',
        filesystem: 'Couldn’t access model storage. Check available space and try again.',
        integrity: 'The file did not pass verification. Please download it again.',
      }[status.code];
  }
}
function promptDownload(choice: DownloadChoice) {
  const { store: weights } = modelFor(choice);
  const large = choice === 'multilingual';
  Alert.alert(
    large ? 'Download Gemma?' : 'Download Qwen?',
    'Recall will request a ' +
      (large ? '3.35 GB' : '491 MB') +
      ' model from Hugging Face. The host can see your IP address. No notes or questions are sent. Wi-Fi is recommended. After installation it runs offline.',
    [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Download',
        onPress: () => {
          void weights.install();
        },
      },
    ],
  );
}
function promptRemoval(choice: DownloadChoice) {
  Alert.alert(
    'Remove downloaded model?',
    'Your memories and chats will stay. Search works without a model.',
    [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: () => {
          void removeOne(choice);
        },
      },
    ],
  );
}

function TransferMeter({ weights }: { weights: ModelStore }) {
  const p = usePalette();
  const progress = useSyncExternalStore(weights.subscribe, weights.snapshot);
  if (progress.state !== 'downloading') return null;
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel="Model download"
      accessibilityValue={{ min: 0, max: 100, now: progress.percent }}
      style={{ height: 6, backgroundColor: p.tint, borderRadius: 3 }}
    >
      <View
        style={{
          height: 6,
          width: `${progress.percent}%`,
          backgroundColor: p.accent,
          borderRadius: 3,
        }}
      />
    </View>
  );
}

export function ModelControls({ mode, onChange }: { mode: Mode; onChange: (value: Mode) => void }) {
  const p = usePalette();
  const { library, commit } = useSession();
  const choice = library.preferences?.download ?? 'compact';
  const large = choice === 'multilingual';
  const { store: weights, capacity } = modelFor(choice);
  // Keep Android TextView layout fixed while bytes arrive. Only the accessible
  // meter updates on each percent. iOS retains its inline percentage.
  const installed = useSyncExternalStore<InstallationPhase>(
    weights.subscribe,
    Platform.OS === 'android' ? weights.phase : weights.snapshot,
  );
  const status = useStatus(system, usesSystem(mode));
  const [device, setDevice] = useState(capacity);
  // Recheck on installation and foregrounding. Do not query ActivityManager
  // for every byte-progress render. Inference always does its own fresh check.
  useEffect(() => {
    const refresh = () => setDevice(capacity());
    refresh();
    const sub = AppState.addEventListener('change', (next) => {
      if (next === 'active') refresh();
    });
    return () => sub.remove();
  }, [installed.state, capacity]);
  function choose(value: Mode) {
    if (mode === value) return;
    if (!needsSystemNotice(Platform.OS, mode, value)) return onChange(value);
    Alert.alert(
      'Allow System AI?',
      'Gemini Nano writes chat replies and helps phrase answers on this device. Google’s ML Kit may send identifiers, device details, input and output sizes, and usage and performance metrics to Google. Your words stay on this device. Choose Search only or Downloaded AI to skip ML Kit.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Allow', onPress: () => onChange(value) },
      ],
    );
  }
  useEffect(() => {
    void weights.check();
  }, [weights]);
  const cancel = installed.state === 'downloading' || installed.state === 'verifying';
  const switching = cancel || ['checking', 'cancelling', 'removing'].includes(installed.state);
  const remove = installed.state === 'ready';
  const canInstall = ['absent', 'error'].includes(installed.state) && device !== 'unsupported';
  const action = cancel ? 'Cancel download' : remove ? 'Remove model' : 'Download model';
  const Icon = cancel ? X : remove ? Trash2 : Download;
  const color = remove ? p.danger : p.accent;
  return (
    <>
      <Txt weight={700} size={15} color={p.muted} accessibilityRole="header">
        Answer mode
      </Txt>
      <Glass style={{ paddingHorizontal: 16 }}>
        {(Object.keys(modes) as Mode[]).map((value) => (
          <Tap
            key={value}
            accessibilityRole="radio"
            accessibilityState={{ checked: value === mode }}
            onPress={() => choose(value)}
            style={[
              s.row,
              {
                minHeight: 54,
                paddingVertical: 12,
                borderBottomColor: p.rule,
                borderBottomWidth: 1,
              },
            ]}
          >
            <Txt style={s.grow} weight={600}>
              {modes[value]}
            </Txt>
            {mode === value && <Check size={21} color={p.accent} />}
          </Tap>
        ))}
        <View style={{ gap: 6, paddingVertical: 14 }}>
          <Txt size={14} color={p.muted}>
            {mode === 'auto'
              ? 'Try System AI first, then an installed model. Nothing downloads automatically.'
              : mode === 'search'
                ? 'Search local notes and get structured replies without running a language model.'
                : 'If the model is unavailable, you’ll still get local search and structured replies.'}
          </Txt>
          {usesSystem(mode) && (
            <Txt color={p.muted} size={14}>
              System AI · {status ? readinessLabel(status) : 'Checking this device…'}
            </Txt>
          )}
        </View>
      </Glass>
      <Txt weight={700} size={15} color={p.muted} accessibilityRole="header">
        Optional download
      </Txt>
      <Glass style={{ paddingHorizontal: 16, paddingTop: 15, paddingBottom: 8, gap: 6 }}>
        <View style={[s.row, { gap: 6 }]}>
          {(['compact', 'multilingual'] as const).map((option) => {
            const checked = choice === option;
            return (
              <Tap
                key={option}
                accessibilityRole="radio"
                accessibilityState={{ checked, disabled: switching }}
                disabled={switching}
                style={[
                  s.grow,
                  s.center,
                  {
                    minHeight: 48,
                    padding: 6,
                    borderRadius: 14,
                    backgroundColor: checked ? p.tint : p.base,
                  },
                ]}
                onPress={() => {
                  if (!checked)
                    commit((state) => ({
                      ...state,
                      preferences: { ...state.preferences, download: option },
                    }));
                }}
              >
                <Txt color={checked ? p.accent : p.muted} size={14} weight={700}>
                  {option === 'compact' ? 'Qwen 0.5B' : 'Gemma 4 E2B'}
                </Txt>
              </Tap>
            );
          })}
        </View>
        <Txt weight={700}>{weights.spec.name}</Txt>
        <Txt size={14} color={p.muted}>
          {large
            ? 'For multilingual chat on devices with more memory. Uses at least 3.65 GB of available RAM.'
            : 'A smaller model for short replies. Conversation quality varies, especially in Filipino.'}
        </Txt>
        <Txt size={14} color={installed.state === 'error' ? p.danger : p.muted}>
          {device === 'unsupported' && !remove
            ? 'Unavailable on this device'
            : description(installed, device, large)}
        </Txt>
        {device === 'low-memory' && (remove || canInstall) && (
          <Txt size={14} color={p.muted} accessibilityLiveRegion="polite">
            {remove
              ? 'Memory is low. Recall will check again when you ask and use search if needed.'
              : 'Memory is low. Even after installing, you may need to close other apps to use this model.'}
          </Txt>
        )}
        {installed.state === 'downloading' && <TransferMeter weights={weights} />}
        {(cancel || remove || canInstall) && (
          <Tap
            onPress={
              cancel
                ? weights.cancel
                : remove
                  ? () => promptRemoval(choice)
                  : () => promptDownload(choice)
            }
            style={[s.row, { minHeight: 48 }]}
          >
            <Icon color={color} size={19} />
            <Txt color={color} weight={700} style={s.grow}>
              {action}
            </Txt>
          </Tap>
        )}
      </Glass>
      <Txt color={p.muted} size={14} style={{ lineHeight: 21 }}>
        AI Chat uses recent messages on this device. Ask can search without a model. Check saved
        facts against the linked original. Selecting a model does not download or remove files.
      </Txt>
    </>
  );
}
