/**
 * Shared Flow quit confirm (`04 §6.9`): ✕ and Android back open the same sheet.
 * Used by the lesson, review session, mistakes retry and placement question loop.
 */
import { useCallback, useEffect, useState } from 'react';
import { BackHandler, Platform } from 'react-native';
import { useRouter } from 'expo-router';
import { BottomSheet, Button, Stack, Text, useLocale } from '@boro/ui';

export interface QuitSheetProps {
  readonly open: boolean;
  readonly onStay: () => void;
  readonly onQuit: () => void;
}

/** "পাঠ ছেড়ে যাবে?" — staying is the primary action (`04 §6.9`). */
export function QuitSheet({ open, onStay, onQuit }: QuitSheetProps): React.ReactElement {
  const { t } = useLocale();
  return (
    <BottomSheet
      visible={open}
      onClose={onStay}
      accessibilityLabel={t('lesson.quitTitle')}
      testID="lesson-quit"
    >
      <Stack gap={4}>
        <Text token="title-m">{t('lesson.quitTitle')}</Text>
        <Text token="body-m" color="text/secondary">
          {t('lesson.quitBody')}
        </Text>
        <Button variant="slab" size="lg" label={t('lesson.continue')} onPress={onStay} />
        <Button variant="plain" size="lg" label={t('lesson.quitConfirm')} onPress={onQuit} />
      </Stack>
    </BottomSheet>
  );
}

/**
 * When `active`, ✕ / Android back open the quit sheet instead of leaving.
 * Hardware back is Android-only — elsewhere there is nothing to intercept.
 */
export function useQuitConfirmation(active: boolean): {
  readonly open: boolean;
  readonly requestQuit: () => void;
  readonly stay: () => void;
  readonly quit: () => void;
} {
  const [open, setOpen] = useState(false);
  const router = useRouter();

  useEffect(() => {
    if (!active || Platform.OS !== 'android') return undefined;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setOpen(true);
      return true;
    });
    return () => sub.remove();
  }, [active]);

  const requestQuit = useCallback(() => setOpen(true), []);
  const stay = useCallback(() => setOpen(false), []);
  const quit = useCallback(() => {
    setOpen(false);
    if (router.canGoBack()) router.back();
    else router.replace('/');
  }, [router]);

  return { open, requestQuit, stay, quit };
}
