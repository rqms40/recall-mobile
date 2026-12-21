import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  AccessibilityInfo,
  Appearance,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  useColorScheme,
  View,
  type TextProps,
  type ViewStyle,
  type StyleProp,
} from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { GlassView, isGlassEffectAPIAvailable, isLiquidGlassAvailable } from 'expo-glass-effect';
import { LinearGradient } from 'expo-linear-gradient';
import { light, dark, space, radius, shadow, type, colors } from './tokens';
import type { Preferences } from '../domain/memory';
import type { LucideIcon } from 'lucide-react-native';

const nativeGlass =
  Platform.OS === 'ios' && isGlassEffectAPIAvailable() && isLiquidGlassAvailable();
const Palette = createContext<
  (typeof light | typeof dark) & {
    reader: boolean;
    opaque: boolean;
    animate: boolean;
    motion: boolean;
  }
>({ ...light, reader: false, opaque: false, animate: true, motion: true });
export const usePalette = () => useContext(Palette);
// A solid Android selection can hide text. Keep the cursor and grab handles opaque.
export function inputColors(p: ReturnType<typeof usePalette>) {
  return Platform.OS === 'android'
    ? { selectionColor: p.selection, selectionHandleColor: p.accent, cursorColor: p.accent }
    : { selectionColor: p.accent };
}

export function Theme({
  children,
  preferences,
}: {
  children: ReactNode;
  preferences?: Preferences;
}) {
  const appearance = preferences?.appearance ?? 'auto';
  useEffect(() => {
    Appearance.setColorScheme(appearance);
  }, [appearance]);
  const [reduced, reduce] = useState(useReducedMotion());
  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then(reduce);
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', reduce);
    return () => subscription.remove();
  }, []);
  const [reader, setReader] = useState(false);
  useEffect(() => {
    void AccessibilityInfo.isScreenReaderEnabled().then(setReader);
    const event = AccessibilityInfo.addEventListener('screenReaderChanged', setReader);
    return () => event.remove();
  }, []);
  const mode = useColorScheme();
  const [opaque, set] = useState(Platform.OS === 'ios');
  useEffect(() => {
    if (Platform.OS !== 'ios') return;
    void AccessibilityInfo.isReduceTransparencyEnabled().then(set);
    const event = AccessibilityInfo.addEventListener('reduceTransparencyChanged', set);
    return () => event.remove();
  }, []);
  const palette = useMemo(
    () => ({
      ...((appearance === 'auto' ? mode : appearance) === 'dark' ? dark : light),
      opaque,
      reader,
      motion: !reduced,
      animate: !reduced && preferences?.animate !== false,
    }),
    [appearance, mode, opaque, reduced, reader, preferences?.animate],
  );
  return <Palette.Provider value={palette}>{children}</Palette.Provider>;
}
export const s = StyleSheet.create({
  center: { alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.row },
  spread: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  grow: { flex: 1 },
  pad: { paddingHorizontal: space.page },
  stack: { gap: 14 },
  body: { paddingHorizontal: space.page, paddingBottom: 22, gap: 14 },
  switch: Platform.OS === 'android' ? { width: 52, height: 48 } : {},
  round: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  field: { fontFamily: 'Manrope_500Medium', fontSize: 16, letterSpacing: -0.15, padding: 0 },
});
export function Sky({ hero = false }: { hero?: boolean }) {
  const p = usePalette();
  return (
    <LinearGradient
      pointerEvents="none"
      style={StyleSheet.absoluteFill}
      colors={hero ? p.sky : p.page}
      locations={[0, 0.39, 0.78]}
    />
  );
}
export function Glass({
  children,
  r = radius.card,
  style,
  control = false,
}: {
  children: ReactNode;
  r?: number;
  style?: StyleProp<ViewStyle>;
  control?: boolean;
}) {
  const p = usePalette();
  if (control && nativeGlass && !p.opaque)
    return (
      <GlassView
        glassEffectStyle="regular"
        colorScheme={p.dark ? 'dark' : 'light'}
        style={[{ borderRadius: r }, style]}
      >
        {children}
      </GlassView>
    );
  return (
    <View
      style={[
        {
          backgroundColor: p.opaque ? p.solid : p.panel,
          borderRadius: r,
          borderWidth: 1,
          borderColor: p.edge,
          boxShadow: p.dark ? shadow.dark : shadow.light,
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}
export function Txt({
  weight = 500,
  size = 16,
  color,
  style,
  ...other
}: TextProps & { weight?: 500 | 600 | 700; size?: number; color?: string }) {
  const p = usePalette();
  return (
    <Text
      {...other}
      style={[
        {
          fontFamily: type[weight],
          fontSize: size,
          letterSpacing: size > 22 ? -0.9 : size > 15 ? -0.32 : 0,
          color: color ?? p.ink,
        },
        style,
      ]}
    />
  );
}
export function Tap({
  style,
  ...other
}: Omit<React.ComponentPropsWithRef<typeof Pressable>, 'style'> & {
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      {...other}
      style={({ pressed }) => [style, pressed && { opacity: 0.62 }]}
    />
  );
}
export function Circle({
  icon: Icon,
  label,
  press,
}: {
  icon: LucideIcon;
  label: string;
  press: () => void;
}) {
  const p = usePalette();
  return (
    <Glass control r={24} style={{ boxShadow: 'none' }}>
      <Tap accessibilityLabel={label} onPress={press} style={s.round}>
        <Icon color={p.ink} strokeWidth={1.85} size={22} />
      </Tap>
    </Glass>
  );
}
export function Primary({
  label,
  press,
  disabled = false,
}: {
  label: string;
  press: () => void;
  disabled?: boolean;
}) {
  return (
    <Tap
      onPress={press}
      disabled={disabled}
      accessibilityState={{ disabled }}
      style={[
        s.center,
        {
          backgroundColor: colors.royal,
          minHeight: 54,
          borderRadius: radius.control,
          opacity: disabled ? 0.5 : 1,
        },
      ]}
    >
      <Txt
        size={16}
        weight={700}
        color="white"
        style={{ textAlign: 'center', paddingHorizontal: 12, paddingVertical: 10 }}
      >
        {label}
      </Txt>
    </Tap>
  );
}
