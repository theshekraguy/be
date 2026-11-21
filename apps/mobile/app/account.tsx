import { useCallback, useState } from 'react';
import { ScrollView, Share, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { layout, textStyle, typography } from '@boro/tokens';
import {
  Box,
  Button,
  Card,
  NavBar,
  Stack,
  Text,
  TextSkeleton,
  spaceAt,
  useLocale,
  useTheme,
} from '@boro/ui';
import type { DeletionRequest } from '@boro/schemas';
import {
  DELETE_CONFIRM,
  REASON_MAX_CHARS,
  deletionRequest,
  exportJson,
  exportSections,
  exportSizeLabel,
  reasonCountLabel,
} from '../src/account/state';
import { apiConfig, forgetAccount } from '../src/api/config';
import { deleteAccount, getExport } from '../src/api/client';
import { ANSWER_SCROLL_TAPS } from '../src/exercise/keyboard';
import { isNetworkFailure } from '../src/net/connectivity';
import { reviewErrorKey } from '../src/review/session';

const BODY_LINE = typography['body-m'].lineHeightBn ?? typography['body-m'].lineHeight;

/**
 * Account & data (`03 ON-10`) — a detail screen (`04 §6.7`). Export shares the
 * JSON bundle. Delete asks for the API's literal, then anonymises and returns
 * home as a new guest.
 *
 * Delete is single-shot: no idempotency key. A 401 from the call is treated
 * as already deleted inside `deleteAccount`.
 *
 * Offline mutation failures leave the retry to the global banner (`04 §6.11`);
 * a server error still shows an inline retry on the card.
 *
 * TODO(spec): no control on this screen returns home. System back pops the
 * stack. The brief doesn't say what a tap does besides export and delete.
 */
export default function AccountScreen(): React.ReactElement {
  const theme = useTheme();
  const { t } = useLocale();
  const router = useRouter();
  return (
    <View style={{ flex: 1, backgroundColor: theme.colors['bg/page'] }}>
      <NavBar
        title={t('account.title')}
        onBack={() => router.back()}
        backLabel={t('nav.back')}
        testID="account-nav"
      />
      <ScrollView
        keyboardShouldPersistTaps={ANSWER_SCROLL_TAPS}
        contentContainerStyle={{ padding: layout.gutterMobile, gap: layout.sectionGap }}
      >
        <ExportCard />
        <DeleteCard />
      </ScrollView>
    </View>
  );
}

function ExportCard(): React.ReactElement {
  const copy = useLocale();
  const { t } = copy;
  const [exported, setExported] = useState<string | null>(null);
  const exp = useMutation({
    mutationFn: async () => exportJson(await getExport(apiConfig())),
    onSuccess: (json) => {
      setExported(json);
      // The message is the bundle. Nothing here logs it (`05 §10`).
      void shareBundle(json, t('account.exportShareTitle'));
    },
  });
  const { mutate, isPending, isError, error } = exp;

  const onExport = useCallback(() => {
    if (isPending) return;
    setExported(null);
    mutate();
  }, [isPending, mutate]);

  const showRetry = isError && !isNetworkFailure(error);

  return (
    <Card>
      <Stack gap={3}>
        <Text token="title-s">{t('account.exportTitle')}</Text>
        <Text token="body-m" color="text/secondary">
          {t('account.exportLead')}
        </Text>
        {exportSections(copy).map((section) => (
          <Text key={section.id} token="body-m">
            {section.label}
          </Text>
        ))}
        {exported !== null && !isPending ? (
          <Text token="body-m">{exportSizeLabel(exported, copy)}</Text>
        ) : null}
        {isPending ? (
          <TextSkeleton lineHeight={BODY_LINE} lines={2} gap={2} />
        ) : showRetry ? (
          <ProblemCard error={error} onRetry={onExport} />
        ) : (
          <Button
            variant="secondary"
            size="lg"
            label={t('account.exportAction')}
            onPress={onExport}
          />
        )}
      </Stack>
    </Card>
  );
}

/** Opens the OS share sheet. A dismissal is not a failed export. */
async function shareBundle(json: string, title: string): Promise<void> {
  try {
    await Share.share({ message: json, title });
  } catch {
    // The sheet was dismissed, or this device has nothing that can receive it.
    // The size is already on screen. The message is the bundle, so it is not logged.
  }
}

function DeleteCard(): React.ReactElement {
  const copy = useLocale();
  const { t } = copy;
  const router = useRouter();
  const queryClient = useQueryClient();
  const [confirm, setConfirm] = useState('');
  const [reason, setReason] = useState('');
  const body = deletionRequest(confirm, reason);

  const deletion = useMutation({
    mutationFn: async (request: DeletionRequest) => {
      await deleteAccount(apiConfig(), request);
      await forgetAccount();
      // Drop the previous learner's reads before home paints. A refetch keeps
      // stale data on screen (`sectionPending`), which would be the deleted account.
      await queryClient.cancelQueries();
      queryClient.clear();
    },
    onSuccess: () => {
      router.replace('/');
    },
  });
  const { mutate, reset, isPending, isError, error } = deletion;

  const onConfirm = useCallback(
    (next: string) => {
      setConfirm(next);
      reset();
    },
    [reset],
  );
  const onReason = useCallback(
    (next: string) => {
      setReason(next.slice(0, REASON_MAX_CHARS));
      reset();
    },
    [reset],
  );
  const onDelete = useCallback(() => {
    if (isPending || body === null) return;
    mutate(body);
  }, [isPending, body, mutate]);

  const showRetry = isError && !isNetworkFailure(error);

  return (
    <Card>
      <Stack gap={3}>
        <Text token="title-s">{t('account.deleteTitle')}</Text>
        <Text token="body-m">{t('account.deleteBody')}</Text>
        <Field
          label={t('account.confirmLabel')}
          value={confirm}
          onChangeText={onConfirm}
          placeholder={DELETE_CONFIRM}
          autoCapitalize="characters"
          editable={!isPending}
        />
        <Field
          label={t('account.reasonLabel')}
          value={reason}
          onChangeText={onReason}
          placeholder={t('account.reasonPlaceholder')}
          autoCapitalize="sentences"
          maxLength={REASON_MAX_CHARS}
          multiline
          editable={!isPending}
        />
        <Text token="body-s" color="text/tertiary">
          {reasonCountLabel(reason, copy)}
        </Text>
        {showRetry ? <ProblemCard error={error} onRetry={onDelete} /> : null}
        <Button
          variant="danger"
          size="lg"
          label={t('account.deleteAction')}
          disabled={body === null || isPending}
          onPress={onDelete}
        />
      </Stack>
    </Card>
  );
}

function Field({
  label,
  value,
  onChangeText,
  placeholder,
  autoCapitalize,
  maxLength,
  multiline = false,
  editable,
}: {
  readonly label: string;
  readonly value: string;
  readonly onChangeText: (next: string) => void;
  readonly placeholder: string;
  readonly autoCapitalize: 'characters' | 'sentences';
  readonly maxLength?: number;
  readonly multiline?: boolean;
  readonly editable: boolean;
}): React.ReactElement {
  const theme = useTheme();
  // Bangla line height for the whole field. A reason is often Bangla, and a
  // Latin line height clips conjuncts (CLAUDE.md §8).
  const face = textStyle('body-m', 'bangla');
  return (
    <Stack gap={2}>
      <Text token="label-m">{label}</Text>
      <Box
        background="bg/surface-sunken"
        borderColor="border/strong"
        borderRadius="md"
        paddingX={3}
        style={{ minHeight: layout.minTouchTarget, justifyContent: 'center' }}
      >
        <TextInput
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor={theme.colors['text/tertiary']}
          accessibilityLabel={label}
          autoCorrect={false}
          autoCapitalize={autoCapitalize}
          editable={editable}
          multiline={multiline}
          allowFontScaling={false}
          underlineColorAndroid="transparent"
          {...(maxLength !== undefined ? { maxLength } : {})}
          style={{
            fontFamily: face.fontFamily,
            fontSize: face.fontSize * theme.fontScale,
            lineHeight: face.lineHeight * theme.fontScale,
            color: theme.colors['text/primary'],
            paddingVertical: spaceAt(2),
          }}
        />
      </Box>
    </Stack>
  );
}

/** A server error's retry. Network failures are the app's one banner (`04 §6.11`). */
function ProblemCard({
  error,
  onRetry,
}: {
  readonly error: unknown;
  readonly onRetry: () => void;
}): React.ReactElement {
  const { t } = useLocale();
  return (
    <Stack gap={3}>
      <Text token="body-m">{t(reviewErrorKey(error))}</Text>
      <Button label={t('error.retry')} onPress={onRetry} />
    </Stack>
  );
}
