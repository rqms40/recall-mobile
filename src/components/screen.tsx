import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Sky, Txt, s } from './glass';

export function Screen({
  title,
  left,
  right,
  children,
  hero = false,
  hideHeader = false,
  onViewport,
  overlay,
}: {
  hero?: boolean;
  hideHeader?: boolean;
  onViewport?: (height: number) => void;
  title: string;
  left?: ReactNode;
  right?: ReactNode;
  children: ReactNode;
  overlay?: ReactNode;
}) {
  const { top, bottom } = useSafeAreaInsets();
  const ios = Platform.OS === 'ios';
  // Android native tabs inset the scene automatically. On iOS reserve space
  // for the tab bar outside the scroll view so the composer stays above it.
  return (
    <View style={[s.grow, { paddingBottom: ios ? bottom : 0 }]}>
      <Sky hero={hero} />
      <KeyboardAvoidingView behavior={ios ? 'padding' : 'height'} style={s.grow}>
        <View
          style={[s.grow, { marginTop: top + 6 }]}
          onLayout={onViewport && ((e) => onViewport(e.nativeEvent.layout.height))}
        >
          {/* Keep the native parent mounted when the overlay changes accessibility.
              Reparenting the focused draft dismisses the Android keyboard. */}
          <View
            collapsable={false}
            style={s.grow}
            importantForAccessibility={overlay ? 'no-hide-descendants' : 'auto'}
            accessibilityElementsHidden={!!overlay}
          >
            {!hideHeader && (
              <View
                style={[s.spread, s.pad, !!left && { gap: 4 }, { minHeight: 52, marginBottom: 6 }]}
              >
                {left}
                <Txt
                  size={left ? 20 : 29}
                  numberOfLines={left ? 1 : 2}
                  weight={700}
                  accessibilityRole="header"
                  style={{ letterSpacing: -0.8, flexShrink: 1 }}
                >
                  {title}
                </Txt>
                {right}
              </View>
            )}
            {children}
          </View>
          {overlay}
        </View>
      </KeyboardAvoidingView>
    </View>
  );
}
