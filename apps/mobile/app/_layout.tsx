import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { AccessibilityInfo, Platform } from 'react-native';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import { useFonts } from 'expo-font';
import {
  MutationCache,
  QueryCache,
  QueryClient,
  QueryClientProvider,
  useQuery,
} from '@tanstack/react-query';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  HapticsProvider,
  SoundProvider,
  LocaleProvider,
  ThemeProvider,
  AudioProvider,
  Banner,
  detectLiteMode,
  useLocale,
  useTheme,
} from '@boro/ui';
import { DEFAULT_LOCALE } from '@boro/i18n';
import { FONT_ASSETS } from '../src/fonts/fonts';
import { apiConfig } from '../src/api/config';
import { getSettings } from '../src/api/client';
import { playClip, stopClip } from '../src/platform/audio';
import { playFeedback, playSfx, setSfxEnabled } from '../src/platform/sfx';
import { setHapticsEnabled } from '../src/platform/haptics';
import { analytics, setAnalyticsContext, startAnalyticsSession } from '../src/analytics/analytics';
import {
  androidApiLevel,
  deviceInfo,
  hapticsChoice,
  liteChoice,
  soundEffectsChoice,
  themeChoice,
} from '../src/settings/device';
import { SETTINGS_QUERY_KEY } from '../src/settings/state';
import { connectivity, outcomeOf, reachedNetwork } from '../src/net/connectivity';
import { useSyncLoop } from '../src/offline/useSyncLoop';

// Held until the fonts are registered. Showing a frame of Latin fallback and then
// swapping to Hind Siliguri is the FOUT `04 §4.1` bundles fonts to avoid.
void SplashScreen.preventAutoHideAsync();

/**
 * TanStack Query for server state (`05 §3.1`). The defaults are set for Dhaka 3G
 * rather than a desk: data stays fresh for a minute so a back-navigation does not
 * refetch, and a failed query retries twice before surfacing.
 */
const queryClient = new QueryClient({
  // Every request reports whether it reached the server, so the app shows ONE
  // offline banner instead of a "try again" card per section (`04 §6.11`).
  // A read of the device's own database is not a request (`DEVICE_READ`).
  queryCache: new QueryCache({
    onError: (err, query) => {
      if (reachedNetwork(query.meta)) connectivity.report(outcomeOf(err));
    },
    onSuccess: (_data, query) => {
      if (reachedNetwork(query.meta)) connectivity.report('ok');
    },
  }),
  mutationCache: new MutationCache({
    onError: (err) => connectivity.report(outcomeOf(err)),
    onSuccess: () => connectivity.report('ok'),
  }),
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
  useSyncLoop();
  const theme = useTheme();
  return (
    <SafeAreaView
      edges={['top', 'bottom']}
      style={{ flex: 1, backgroundColor: theme.colors['bg/page'] }}
    >
      {/* Light icons on the dark river; dark icons on the day page. */}
      <StatusBar style={theme.name === 'dark' ? 'light' : 'dark'} />
      <OfflineBanner />
      <Stack screenOptions={{ headerShown: false }} />
    </SafeAreaView>
  );
}

/**
 * The one offline notice for the whole app (`04 §6.11`). Sections keep their last
 * data or their skeleton; this line says why, and one tap retries every read
 * that failed. It leaves by itself as soon as any request succeeds.
 */
function OfflineBanner(): React.ReactElement | null {
  const { t } = useLocale();
  const offline = useSyncExternalStore(connectivity.subscribe, connectivity.isOffline);
  if (!offline) return null;
  return (
    <Banner
      icon="offline"
      message={t('error.offlineBanner')}
      actionLabel={t('error.retryShort')}
      onAction={() => {
        void queryClient.refetchQueries({ predicate: (q) => q.state.status === 'error' });
      }}
      testID="offline-banner"
    />
  );
}

/**
 * Theme, lite mode, language, numerals and sound effects come from `GET /v1/me/settings`, the
 * same cache the settings screen writes, so a save changes the running app.
 * Until that read resolves, theme and lite stay `system` and `auto`, the
 * language is Bangla, numerals are Latin and sound effects are on (`03 §14`). Reduce motion is the
 * OS flag (AQ26): it is not one of the synced rows.
 *
 * `auto` uses the Android API level and OS reduce-motion. Memory, the low-RAM
 * flag and fps are not readable here; `deviceInfo` fills those as not low-end.
 */
function ThemedApp(): React.ReactElement {
  const settings = useQuery({
    queryKey: SETTINGS_QUERY_KEY,
    queryFn: () => getSettings(apiConfig()),
    retry: 1,
  });
  const device = useReadableDevice();
  const locale = settings.data?.locale ?? DEFAULT_LOCALE;
  const banglaNumerals = settings.data?.numerals === 'bengali';

  useEffect(() => {
    setAnalyticsContext({ locale });
  }, [locale]);

  const soundEffects = soundEffectsChoice(settings.data);
  useEffect(() => {
    setSfxEnabled(soundEffects);
  }, [soundEffects]);

  const hapticsOn = hapticsChoice(settings.data);
  useEffect(() => {
    setHapticsEnabled(hapticsOn);
  }, [hapticsOn]);

  return (
    <ThemeProvider
      appearance={themeChoice(settings.data)}
      lite={detectLiteMode(deviceInfo(liteChoice(settings.data), device))}
      reduceMotion={device.reduceMotion === true}
    >
      <HapticsProvider play={playFeedback}>
        <SoundProvider play={playSfx}>
          <AudioProvider play={playClip} stop={stopClip}>
            <LocaleProvider locale={locale} banglaNumerals={banglaNumerals}>
              <Screens />
            </LocaleProvider>
          </AudioProvider>
        </SoundProvider>
      </HapticsProvider>
    </ThemeProvider>
  );
}

function useReadableDevice(): {
  readonly androidApiLevel: number | null;
  readonly reduceMotion: boolean | null;
} {
  const [reduceMotion, setReduceMotion] = useState<boolean | null>(null);

  useEffect(() => {
    let alive = true;
    const read = async (): Promise<void> => {
      try {
        const value = await AccessibilityInfo.isReduceMotionEnabled();
        if (alive) setReduceMotion(value);
      } catch {
        // The platform did not answer. Null stays "not reduced" in deviceInfo.
        if (alive) setReduceMotion(null);
      }
    };
    void read();
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', (value) => {
      setReduceMotion(value);
    });
    return () => {
      alive = false;
      subscription.remove();
    };
  }, []);

  return {
    androidApiLevel: androidApiLevel(Platform.OS, Platform.Version),
    reduceMotion,
  };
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

  // Gesture Handler 3 throws on any GestureDetector outside this root (the forest had
  // one until P82); web does not check, so only a phone would show the crash.
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <QueryClientProvider client={queryClient}>
        <ThemedApp />
      </QueryClientProvider>
    </GestureHandlerRootView>
  );
}
