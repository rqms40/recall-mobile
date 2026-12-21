import { useCallback, useEffect, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { Platform, View } from 'react-native';
import { RotateCcw } from 'lucide-react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { selectionAsync } from 'expo-haptics';
import { secondsLeft, type Notice } from '../domain/feedback';
import { useNotices } from './notice-provider';
import { deleteMemory } from '../domain/delete';
import type { Library } from '../domain/memory';
import { removeHistory, type HistoryTarget } from '../domain/history';
import { useSession } from '../storage/context';
import { nativeBridge } from '../ai/system';
import { motion, radius } from './tokens';
import { Tap, Txt, s, usePalette } from './glass';

function Countdown({ item }: { item: Notice }) {
  const [remaining, setRemaining] = useState(() => secondsLeft(item));
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const tick = () => {
      const now = performance.now();
      const seconds = secondsLeft(item, now);
      setRemaining(seconds);
      if (seconds)
        timer = setTimeout(tick, Math.max(1, item.deadline - now - (seconds - 1) * 1000));
    };
    tick();
    return () => clearTimeout(timer);
  }, [item]);
  return (
    <Txt
      accessible={false}
      accessibilityLiveRegion="none"
      size={15}
      weight={700}
      color={usePalette().base}
    >
      Undo · {remaining}s
    </Txt>
  );
}

export function useFeedback() {
  const { manager, item } = useNotices();
  const p = usePalette();
  const [visible, setVisible] = useState(false);
  useFocusEffect(
    useCallback(() => {
      setVisible(true);
      return () => {
        setVisible(false);
        manager.clear();
      };
    }, [manager]),
  );
  const toast = visible && item && (
    <Animated.View
      entering={p.motion ? FadeIn.duration(motion.quick) : undefined}
      style={[s.pad, { paddingVertical: 6 }]}
    >
      <View
        style={[
          s.row,
          {
            borderRadius: radius.control,
            backgroundColor: p.ink,
            paddingLeft: 16,
            paddingRight: 8,
            minHeight: 48,
          },
        ]}
      >
        <Txt
          weight={600}
          size={14}
          color={p.base}
          accessibilityLabel={item.message + (item.undo ? '. Undo available.' : '')}
          accessibilityLiveRegion="polite"
          style={[s.grow, { paddingVertical: 12 }]}
        >
          {item.message}
        </Txt>
        {item.undo && (
          <Tap
            accessibilityLabel="Undo"
            onPress={() => manager.reverse(item.undo)}
            style={[s.row, { minHeight: 48, gap: 6, paddingHorizontal: 10 }]}
          >
            <RotateCcw color={p.base} size={16} />
            <Countdown item={item} />
          </Tap>
        )}
      </View>
    </Animated.View>
  );
  return { toast, show: manager.show, clear: manager.clear };
}

// The parent screen's feedback remains available after dismissing the editor.
// A proposal can provide an additional validation against the latest snapshot.
export function useDeleteMemory() {
  const { commit } = useSession();
  const { manager } = useNotices();
  return useCallback(
    (id: string, allowed?: (data: Library) => boolean) => {
      let action: ReturnType<typeof deleteMemory>;
      const saved = commit((state) => {
        if (allowed && !allowed(state)) return state;
        action = deleteMemory(state, id);
        return action?.next ?? state;
      });
      const undo = action?.undo;
      if (!saved || !undo) return false;
      manager.show('Memory deleted', () => {
        let changed = false;
        return (
          commit((latest) => {
            const restored = undo(latest);
            changed = restored !== latest;
            return restored;
          }) && changed
        );
      });
      return true;
    },
    [commit, manager],
  );
}

export function useHistoryActions() {
  const { commit } = useSession();
  const feedback = useFeedback();
  const { show } = feedback;
  const erase = useCallback(
    (target: HistoryTarget) => {
      let action: ReturnType<typeof removeHistory>;
      const saved = commit((latest) => {
        action = removeHistory(latest, target);
        return action?.next ?? latest;
      });
      const undo = action?.undo;
      if (!saved || !undo) return;
      void selectionAsync().catch(() => {});
      show(target.turn ? 'Message deleted' : 'Chat deleted', () => {
        let changed = false;
        return (
          commit((latest) => {
            const result = undo(latest);
            changed = result !== latest;
            return result;
          }) && changed
        );
      });
    },
    [commit, show],
  );
  const copy = useCallback(
    async (text: string) => {
      try {
        if (await nativeBridge?.copyPrivate?.(text)) {
          // Android 13+ gives its own feedback, with a sensitive preview.
          if (Platform.OS !== 'android' || Number(Platform.Version) < 33) show('Copied');
          return;
        }
      } catch {
        /* No detail from the OS clipboard should reach the UI. */
      }
      show('Couldn’t copy. Try again.');
    },
    [show],
  );
  return { ...feedback, erase, copy };
}
