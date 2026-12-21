import { useEffect, useRef, useState } from 'react';
import { Modal, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Check, Circle } from 'lucide-react-native';
import { fetch } from 'expo/fetch';
import type { ModelKind } from '../ai/provider';
import { reportReasons, reportVersion, sendReport, type ReportReason } from '../domain/report';
import { Glass, Primary, Tap, Txt, s, usePalette } from './glass';

// The caller passes the public provider type only. The modal has no session,
// text input, persistent queue or access to chat and microphone data.
export function ReportReply({ provider, close }: { provider: ModelKind; close: () => void }) {
  const p = usePalette();
  const [reason, select] = useState<ReportReason>();
  const [status, update] = useState<'ready' | 'sending' | 'sent' | 'failed'>('ready');
  const active = useRef<AbortController | undefined>(undefined);
  useEffect(() => () => active.current?.abort(), []);
  const sent = status === 'sent';
  const sending = status === 'sending';
  const providerName = provider === 'downloaded' ? 'Downloaded AI' : 'System AI';
  async function submit() {
    if (!reason || active.current || sent) return;
    const request = new AbortController();
    active.current = request;
    update('sending');
    const result = await sendReport(reason, provider, fetch, request.signal);
    if (request.signal.aborted) return;
    update(result);
    if (result === 'failed') active.current = undefined;
  }
  return (
    <Modal
      presentationStyle="pageSheet"
      animationType={p.motion ? 'slide' : 'none'}
      onRequestClose={close}
    >
      <SafeAreaView style={[s.grow, { backgroundColor: p.base }]} accessibilityViewIsModal>
        <ScrollView contentContainerStyle={[s.body, { paddingTop: 22, paddingBottom: 24 }]}>
          <Txt size={24} weight={700} accessibilityRole="header" accessibilityLiveRegion="polite">
            {sent ? 'Report sent' : 'Report AI reply'}
          </Txt>
          {sent ? (
            <>
              <Txt>
                The Recall team received your report. Your chat and notes stayed on this device.
              </Txt>
              <Primary label="Done" press={close} />
            </>
          ) : (
            <>
              <Txt size={15} color={p.muted}>
                Choose a reason. The Recall team uses reports to improve reply filters. Your
                message, the reply, notes and audio stay on your phone.
              </Txt>
              <Glass style={{ paddingHorizontal: 14 }}>
                {(Object.keys(reportReasons) as ReportReason[]).map((key) => {
                  const selected = reason === key;
                  const Mark = selected ? Check : Circle;
                  return (
                    <Tap
                      key={key}
                      accessibilityRole="radio"
                      accessibilityLabel={reportReasons[key]}
                      accessibilityState={{ checked: selected, disabled: sending }}
                      disabled={sending}
                      onPress={() => {
                        select(key);
                        update('ready');
                      }}
                      style={[s.row, { minHeight: 51, paddingVertical: 9 }]}
                    >
                      <Mark size={19} color={selected ? p.accent : p.muted} />
                      <Txt
                        size={16}
                        weight={selected ? 700 : 500}
                        color={selected ? p.accent : p.ink}
                        style={s.grow}
                      >
                        {reportReasons[key]}
                      </Txt>
                    </Tap>
                  );
                })}
              </Glass>
              <View style={{ gap: 5 }}>
                <Txt weight={700}>What you’ll send</Txt>
                <Txt size={15} accessibilityLiveRegion="polite">
                  {reason ? reportReasons[reason] : 'Choose a reason'} · {providerName} · Recall{' '}
                  {reportVersion}
                </Txt>
                <Txt size={14} color={p.muted}>
                  Reports expire after 30 days. Sending uses the internet. Cloudflare processes
                  connection details such as your IP address.
                </Txt>
              </View>
              {status === 'failed' && (
                <Txt color={p.danger} accessibilityRole="alert" accessibilityLiveRegion="polite">
                  Delivery couldn’t be confirmed. Check your connection. Recall won’t send again
                  unless you retry.
                </Txt>
              )}
              <Primary
                label={
                  sending ? 'Sending report…' : status === 'failed' ? 'Retry report' : 'Send report'
                }
                disabled={!reason || sending}
                press={submit}
              />
              <Tap onPress={close} style={[s.center, { minHeight: 48 }]}>
                <Txt weight={700} color={p.accent}>
                  {sending ? 'Close' : 'Cancel'}
                </Txt>
              </Tap>
            </>
          )}
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}
