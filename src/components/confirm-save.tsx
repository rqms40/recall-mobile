import { useRef, useState } from 'react';
import { Modal, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CategoryChips } from './category-chips';
import type { Category } from '../domain/memory';
import { Glass, Primary, Tap, Txt, s, usePalette } from './glass';

export type SaveRequest = { text: string; categories: Category[] };
export function ConfirmSave({
  request,
  confirm,
  decline,
}: {
  request: SaveRequest;
  confirm: (text: string, categories: Category[]) => boolean;
  decline: () => void;
}) {
  const p = usePalette();
  const submitted = useRef(false);
  const [chosen, choose] = useState(request.categories);
  return (
    <Modal
      presentationStyle="pageSheet"
      animationType={p.motion ? 'slide' : 'none'}
      onRequestClose={decline}
    >
      <SafeAreaView style={[s.grow, { backgroundColor: p.base }]} accessibilityViewIsModal>
        <ScrollView contentContainerStyle={[s.body, { paddingTop: 22 }]}>
          <Txt size={24} weight={700} accessibilityRole="header">
            Save this memory?
          </Txt>
          <Txt size={15} color={p.muted}>
            Only the text below will be saved. Decline to keep editing your draft.
          </Txt>
          <Glass style={{ padding: 18 }}>
            <Txt size={18}>{request.text}</Txt>
          </Glass>
          <Txt weight={700}>Categories</Txt>
          <CategoryChips selected={chosen} onChange={choose} />
          <View style={{ gap: 6, paddingTop: 12 }}>
            <Primary
              label="Confirm save"
              press={() => {
                if (submitted.current) return;
                submitted.current = true;
                if (!confirm(request.text, chosen)) submitted.current = false;
              }}
            />
            <Tap style={[s.center, { minHeight: 52 }]} onPress={decline}>
              <Txt weight={700} color={p.accent}>
                Decline
              </Txt>
            </Tap>
          </View>
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}
