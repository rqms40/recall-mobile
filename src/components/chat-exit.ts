import { useLayoutEffect } from 'react';
import { chatVisit } from '../domain/chat-visit';

export const leaveChat = chatVisit.leave;
export function useChatExit(stop: () => void) {
  useLayoutEffect(() => {
    const remove = chatVisit.subscribe(stop);
    return () => {
      remove();
      stop();
    };
  }, [stop]);
}
