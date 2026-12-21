import type { ModelKind } from '../ai/provider.ts';
import { website } from '../content/website.ts';

// A closed vocabulary shared with the receiver. Never pass a turn, prompt,
// file, error message or user-supplied string to the transport.
export const reportVersion = '1.0.0';
export const reportReasons = {
  offensive: 'Hate or harassment',
  harmful: 'Dangerous advice',
  sexual: 'Sexual content',
  misleading: 'False or misleading information',
  privacy: 'Privacy concern',
  other: 'Other problem',
} as const;
export type ReportReason = keyof typeof reportReasons;
export function reportPayload(reason: unknown, provider: unknown) {
  if (
    typeof reason !== 'string' ||
    !Object.hasOwn(reportReasons, reason) ||
    (provider !== 'system' && provider !== 'downloaded')
  )
    return;
  return { reason: reason as ReportReason, provider, version: reportVersion };
}

type Post = (
  url: string,
  init: {
    method: 'POST';
    headers: { 'Content-Type': 'application/json' };
    credentials: 'omit';
    redirect: 'error';
    body: string;
    signal: AbortSignal;
  },
) => Promise<{ status: number; headers: { get(name: string): string | null } }>;

export async function sendReport(
  reason: ReportReason,
  provider: ModelKind,
  post: Post,
  signal?: AbortSignal,
  timeout = 12000,
): Promise<'sent' | 'failed'> {
  const body = reportPayload(reason, provider);
  if (!body || signal?.aborted) return 'failed';
  const controller = new AbortController();
  const cancel = () => controller.abort();
  const timer = setTimeout(cancel, timeout);
  signal?.addEventListener('abort', cancel, { once: true });
  try {
    const response = await post(website + '/api/report', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      credentials: 'omit',
      redirect: 'error',
      signal: controller.signal,
    });
    if (
      !controller.signal.aborted &&
      response.status === 204 &&
      response.headers.get('X-Recall-Report') === 'saved'
    )
      return 'sent';
  } catch {
    // Connection details stay out of logs. Nothing is saved for automatic retry.
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', cancel);
  }
  return 'failed';
}
