export type Notice = { message: string; undo?: () => boolean; deadline: number };
type Timer = (delay: number, finish: () => void) => () => void;

export function secondsLeft(item: Notice, now = performance.now()) {
  return Math.max(0, Math.ceil((item.deadline - now) / 1000));
}

// The monotonic deadline controls both the display and the action, even
// when a busy UI thread delays a timer. Undo never goes into storage.
export function notices(
  display: (item?: Notice) => void,
  timer: Timer,
  timeout: (millis: number) => Promise<number>,
  now = () => performance.now(),
) {
  let current: Notice | undefined;
  let cancel: (() => void) | undefined;
  function clear() {
    cancel?.();
    cancel = undefined;
    if (current) display(undefined);
    current = undefined;
  }
  function show(message: string, undo?: () => boolean) {
    clear();
    const minimum = undo ? 7000 : 3200;
    const began = now();
    let item: Notice = { message, undo, deadline: began + minimum };
    current = item;
    display(item);
    const start = (ms: number) => {
      if (item !== current) return;
      const duration = Number.isFinite(ms) ? Math.max(ms, minimum) : minimum;
      if (now() >= item.deadline) return clear();
      const deadline = now() + duration;
      if (item.deadline !== deadline) {
        current = item = { ...item, deadline };
        display(item);
      }
      cancel = timer(duration, () => {
        if (item === current) clear();
      });
    };
    void timeout(minimum).then(start, () => start(minimum));
  }
  function reverse(expected?: Notice['undo']) {
    const action = current?.undo;
    if (!action || !current || (expected && expected !== action)) return;
    if (!secondsLeft(current, now())) return clear();
    clear();
    show(action() ? 'Restored' : 'Things changed. Undo is no longer available.');
  }
  function dismiss(expected: Notice) {
    if (current === expected) clear();
  }
  return { show, reverse, clear, dismiss };
}
