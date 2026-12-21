import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SessionProvider } from '../src/storage/context';
import { Stack } from 'expo-router';
import { useFonts } from 'expo-font';
import { Manrope_500Medium } from '@expo-google-fonts/manrope/500Medium';
import { Manrope_600SemiBold } from '@expo-google-fonts/manrope/600SemiBold';
import { Manrope_700Bold } from '@expo-google-fonts/manrope/700Bold';
import { StatusBar } from 'expo-status-bar';
import { View } from 'react-native';
import { Opening } from '../src/components/opening';
import { onRootLayout } from '../src/components/launch';
import { usePalette } from '../src/components/glass';

export default function Layout() {
  const [ready, failed] = useFonts({ Manrope_500Medium, Manrope_600SemiBold, Manrope_700Bold });
  if (!ready && !failed) return null;
  return (
    <GestureHandlerRootView style={{ flex: 1 }} onLayout={onRootLayout}>
      <SessionProvider>
        <Navigation />
      </SessionProvider>
    </GestureHandlerRootView>
  );
}
function Navigation() {
  const p = usePalette();
  return (
    <View style={{ flex: 1, backgroundColor: p.base }}>
      <StatusBar style={p.dark ? 'light' : 'dark'} />
      <Opening>
        <Stack screenOptions={{ headerShown: false }}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="filters" options={{ presentation: 'modal' }} />
          <Stack.Screen name="memory" options={{ presentation: 'modal' }} />
          <Stack.Screen name="history" options={{ presentation: 'modal' }} />
          <Stack.Screen name="voice" options={{ presentation: 'modal' }} />
          <Stack.Screen name="models" options={{ presentation: 'modal' }} />
          <Stack.Screen name="tour" options={{ presentation: 'modal' }} />
          <Stack.Screen name="guide" options={{ presentation: 'modal' }} />
        </Stack>
      </Opening>
    </View>
  );
}
