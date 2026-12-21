export type Challenge = 'accepted' | 'cancelled' | 'unavailable' | 'failed';
export type Authentication = {
  enrolled: () => Promise<boolean>;
  authenticate: () => Promise<{ success: boolean; error?: string }>;
};

export async function challenge(auth: Authentication): Promise<Challenge> {
  try {
    if (!(await auth.enrolled())) return 'unavailable';
    const result = await auth.authenticate();
    if (result.success) return 'accepted';
    if (result.error && ['user_cancel', 'system_cancel', 'app_cancel'].includes(result.error))
      return 'cancelled';
    return 'failed';
  } catch {
    return 'failed';
  }
}

type LockEvent = 'background' | 'disabled' | Challenge;
export function lockedAfter(wasLocked: boolean, event: LockEvent) {
  if (event === 'disabled' || event === 'accepted') return false;
  return wasLocked || event === 'background';
}
