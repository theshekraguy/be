import { useCallback } from 'react';
import { ScrollView, Switch, View } from 'react-native';
import { Link, useRouter } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { layout, typography } from '@boro/tokens';
import {
  Button,
  Card,
  HStack,
  NavBar,
  OptionChip,
  Stack,
  Text,
  TextSkeleton,
  useLocale,
  useTheme,
} from '@boro/ui';
import type { UserSettings } from '@boro/schemas';
import { apiConfig } from '../src/api/config';
import { getSettings, patchSettings } from '../src/api/client';
import { sectionPending, sectionView } from '../src/home/state';
import { isNetworkFailure } from '../src/net/connectivity';
import { reviewErrorKey } from '../src/review/session';
import {
  SAVE_ERROR_KEY,
  SETTING_ROWS,
  SETTINGS_QUERY_KEY,
  beginSave,
  isUnchanged,
  patchFor,
  presentSettingSections,
  selectChoice,
  settleSave,
  type SettingRowId,
  type SettingsChange,
  type SettingsRowView,
} from '../src/settings/state';

const TITLE_LINE = typography['title-s'].lineHeightBn ?? typography['title-s'].lineHeight;
const BODY_LINE = typography['body-m'].lineHeightBn ?? typography['body-m'].lineHeight;

/**
 * Settings (`03 §14`) — a detail screen (`04 §6.7`). Each tap saves that one
 * field. There is no save button. Options are grouped into Cards with section
 * headers so the long list is scannable.
 *
 * Theme and lite mode are applied by the root layout, which reads this same
 * query, so the running app changes with the optimistic cache write.
 *
 * Language and numerals are applied by the root `LocaleProvider`, which reads
 * this same query, so the screen itself redraws in the new language at once.
 * Sound effects are applied by the root layout, from this same query
 * (`src/platform/sfx.ts`). Data saver, audio quality, audio variety and haptics
 * are stored and not applied yet. The haptics adapter is inert.
 *
 * Offline is the app's one banner (`04 §6.11`).
 *
 * TODO(spec): a failed PATCH rolls back and is not written to the outbox (I2).
 * The brief leaves offline replay out of this task.
 *
 * TODO(spec): a failed load uses the shared error line (`reviewErrorKey`),
 * including the offline sentence. The brief names the generic line for a
 * failed save only.
 */
export default function SettingsScreen(): React.ReactElement {
  const theme = useTheme();
  const copy = useLocale();
  const { t } = copy;
  const router = useRouter();
  const queryClient = useQueryClient();
  const settings = useQuery({
    queryKey: SETTINGS_QUERY_KEY,
    queryFn: () => getSettings(apiConfig()),
    retry: 1,
  });

  const mutation = useMutation({
    mutationFn: (change: SettingsChange) => patchSettings(apiConfig(), patchFor(change)),
    onMutate: async (change) => {
      await queryClient.cancelQueries({ queryKey: SETTINGS_QUERY_KEY });
      const current = queryClient.getQueryData<UserSettings>(SETTINGS_QUERY_KEY);
      if (current === undefined) return { pending: undefined };
      const pending = beginSave(current, change);
      queryClient.setQueryData(SETTINGS_QUERY_KEY, pending.shown);
      return { pending };
    },
    onError: (_err, _change, ctx) => {
      if (ctx?.pending === undefined) return;
      queryClient.setQueryData(SETTINGS_QUERY_KEY, settleSave(ctx.pending, { ok: false }).settings);
    },
    onSuccess: (next, _change, ctx) => {
      const settled =
        ctx?.pending === undefined
          ? next
          : settleSave(ctx.pending, { ok: true, settings: next }).settings;
      queryClient.setQueryData(SETTINGS_QUERY_KEY, settled);
    },
  });
  const { mutate, isPending, isError } = mutation;

  const onChange = useCallback(
    (change: SettingsChange) => {
      if (isPending) return;
      const current = queryClient.getQueryData<UserSettings>(SETTINGS_QUERY_KEY);
      if (current === undefined || isUnchanged(current, change)) return;
      mutate(change);
    },
    [isPending, mutate, queryClient],
  );

  const view = sectionView({
    hasData: settings.data !== undefined,
    isPending: sectionPending(settings.data, settings.isPending, settings.isFetching),
    isError: settings.isError,
    networkFailure: isNetworkFailure(settings.error),
  });

  let body: React.ReactElement;
  if (view === 'skeleton') {
    body = <SettingsSkeleton />;
  } else if (view === 'error') {
    body = <LoadError error={settings.error} onRetry={() => void settings.refetch()} />;
  } else if (settings.data !== undefined) {
    body = (
      <Stack gap={7}>
        {isError ? <Text token="body-m">{t(SAVE_ERROR_KEY)}</Text> : null}
        {presentSettingSections(settings.data, copy).map((section) => (
          <Stack key={section.id} gap={3}>
            <Text token="title-s" accessibilityRole="header">
              {section.title}
            </Text>
            <Card>
              <Stack gap={5}>
                {section.rows.map((row) => (
                  <SettingsControl
                    key={row.id}
                    row={row}
                    disabled={isPending}
                    onChange={onChange}
                  />
                ))}
              </Stack>
            </Card>
          </Stack>
        ))}
      </Stack>
    );
  } else {
    body = <SettingsSkeleton />;
  }

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors['bg/page'] }}>
      <NavBar
        title={t('settings.title')}
        onBack={() => router.back()}
        backLabel={t('nav.back')}
        testID="settings-nav"
      />
      <ScrollView contentContainerStyle={{ padding: layout.gutterMobile, gap: layout.sectionGap }}>
        {body}
      </ScrollView>
    </View>
  );
}

function SettingsControl({
  row,
  disabled,
  onChange,
}: {
  readonly row: SettingsRowView;
  readonly disabled: boolean;
  readonly onChange: (change: SettingsChange) => void;
}): React.ReactElement {
  switch (row.control.kind) {
    case 'link':
      return (
        <Link href="/account" asChild>
          <Button variant="secondary" size="lg" label={row.title} />
        </Link>
      );
    case 'switch':
      return (
        <SwitchRow
          title={row.title}
          on={row.control.on}
          disabled={disabled}
          onChange={(value) => {
            // `id` is the switch field. The kind check does not narrow it.
            if (row.id === 'soundEffects' || row.id === 'haptics') {
              onChange({ field: row.id, value });
            }
          }}
        />
      );
    case 'choice':
      return (
        <Stack gap={3}>
          <Text token="title-s">{row.title}</Text>
          <Stack gap={3}>
            {row.control.options.map((option) => (
              <OptionChip
                key={option.value}
                id={option.value}
                label={option.label}
                state={option.selected ? 'selected' : 'default'}
                disabled={disabled}
                onPress={(value) => {
                  const change = selectChoice(row.id, value);
                  if (change !== null) onChange(change);
                }}
              />
            ))}
          </Stack>
        </Stack>
      );
  }
}

function SwitchRow({
  title,
  on,
  disabled,
  onChange,
}: {
  readonly title: string;
  readonly on: boolean;
  readonly disabled: boolean;
  readonly onChange: (value: boolean) => void;
}): React.ReactElement {
  const theme = useTheme();
  return (
    <HStack gap={3} align="center" style={{ minHeight: layout.minTouchTarget }}>
      <Stack grow>
        <Text token="title-s">{title}</Text>
      </Stack>
      <Switch
        value={on}
        onValueChange={onChange}
        disabled={disabled}
        accessibilityLabel={title}
        trackColor={{
          false: theme.colors['border/strong'],
          true: theme.colors['brand/fill'],
        }}
        thumbColor={theme.colors['bg/surface']}
      />
    </HStack>
  );
}

/** The same blocks the screen shows once the read lands. No spinner. */
function SettingsSkeleton(): React.ReactElement {
  return (
    <Stack gap={7}>
      {SETTING_ROWS.map((id) => (
        <RowSkeleton key={id} id={id} />
      ))}
    </Stack>
  );
}

function RowSkeleton({ id }: { readonly id: SettingRowId }): React.ReactElement {
  const lines = id === 'soundEffects' || id === 'haptics' || id === 'account' ? 1 : 3;
  return (
    <Stack gap={2}>
      <TextSkeleton lineHeight={TITLE_LINE} lines={1} />
      <TextSkeleton lineHeight={BODY_LINE} lines={lines} gap={2} />
    </Stack>
  );
}

function LoadError({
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
