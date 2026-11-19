import { useCallback, useEffect, useState } from 'react';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import { useFonts } from 'expo-font';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaView } from 'react-native-safe-area-context';
import { HapticsProvider, ThemeProvider, AudioProvider, useTheme } from '@boro/ui';
import { FONT_ASSETS } from '../src/fonts/fonts';
import { playClip, stopClip } from '../src/platform/audio';
import { playHaptic } from '../src/platform/haptics';
import { analytics, startAnalyticsSession } from '../src/analytics/analytics';

// Held until the fonts are registered. Showing a frame of Latin fallback and then
// swapping to Hind Siliguri is the FOUT `04 §4.1` bundles fonts to avoid.
void SplashScreen.preventAutoHideAsync();

/**
 * TanStack Query for server state (`05 §3.1`). The defaults are set for Dhaka 3G
 * rather than a desk: data stays fresh for a minute so a back-navigation does not
 * refetch, and a failed query retries twice before surfacing.
 */
const queryClient = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 60_000, retry: 2, refetchOnWindowFocus: false },
  },
});

/**
 * Every screen sits inside the safe area. SDK 54+ draws edge to edge with no opt-out,
 * so without this the first line of every screen slides under the status bar and the
 * last under the gesture bar — found on a physical Android 14 phone (T-007).
 */
function Screens(): React.ReactElement {
  const theme = useTheme();
  return (
    <SafeAreaView
      edges={['top', 'bottom']}
      style={{ flex: 1, backgroundColor: theme.colors['bg/page'] }}
    >
      <Stack screenOptions={{ headerShown: false }} />
    </SafeAreaView>
  );
}

export default function RootLayout(): React.ReactElement | null {
  const [fontsLoaded, fontError] = useFonts(FONT_ASSETS);
  const [sessionStarted, setSessionStarted] = useState(false);

  useEffect(() => {
    if (sessionStarted) return;
    startAnalyticsSession();
    setSessionStarted(true);
  }, [sessionStarted]);

  const onReady = useCallback(() => {
    void SplashScreen.hideAsync();
    analytics.emit('app.session_started', { coldStart: true, startupMs: 0 });
  }, []);

  useEffect(() => {
    // A font that fails to register is not a reason to hold the splash screen
    // forever — the learner gets the app with a system face rather than nothing.
    if (fontsLoaded || fontError !== null) onReady();
  }, [fontsLoaded, fontError, onReady]);

  if (!fontsLoaded && fontError === null) return null;

  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider appearance="system">
        <HapticsProvider play={playHaptic}>
          <AudioProvider play={playClip} stop={stopClip}>
            <StatusBar style="auto" />
            <Screens />
          </AudioProvider>
        </HapticsProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}
