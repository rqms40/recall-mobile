// Native tabs can suspend a subtree, including its effects, before navigation
// listeners run. A previous opt-in cannot become current again on reattachment.
let visit = Symbol();
const handlers = new Set<() => void>();
export const chatVisit = {
  snapshot: () => visit,
  valid: (grant: symbol) => grant === visit,
  subscribe: (listener: () => void) => {
    handlers.add(listener);
    return () => {
      handlers.delete(listener);
    };
  },
  leave: () => {
    visit = Symbol();
    for (const listener of [...handlers]) listener();
  },
};
