/**
 * "Download for offline" on a unit banner (`03 PA-6`, T-031c, P102). The size is
 * shown in a sheet before anything is downloaded. Offline download is a Super
 * feature (AQ32, P144): for a free learner the same sheet explains that instead. A stored unit says so and can be
 * removed to free the space; one left unopened for 30 days is pruned anyway (P97,
 * P109).
 *
 * The device's packs are one query for the whole path, so the banners read a shared
 * list rather than each opening SQLite.
 */
import { useCallback, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BottomSheet, Button, HStack, Icon, Stack, Text, TextSkeleton, useLocale } from '@boro/ui';
import { typography } from '@boro/tokens';
import {
  downloadUnitPack,
  fetchEntitlements,
  fetchPackManifest,
  listStoredPacks,
  pruneIdlePacks,
  removeUnitPack,
} from './packs';
import { downloadFailureKey, downloadGate } from './downloadGate';
import { packSizeLabel } from './size';

export const STORED_PACKS_QUERY_KEY = ['offline', 'packs'] as const;

const BODY_LINE = typography['body-m'].lineHeightBn;

/**
 * The packs on this device. Idle ones are pruned first (`03 PA-6`, P97), so a
 * banner never claims a unit is offline just before the prune removes it.
 */
export function useStoredPacks() {
  return useQuery({
    queryKey: STORED_PACKS_QUERY_KEY,
    queryFn: async () => {
      await pruneIdlePacks();
      return listStoredPacks();
    },
    staleTime: Infinity,
  });
}

export interface UnitPackControlProps {
  readonly unitId: string;
  /** The unit's name, for the sheet's question. */
  readonly heading: string;
}

export function UnitPackControl({
  unitId,
  heading,
}: UnitPackControlProps): React.ReactElement | null {
  const { t } = useLocale();
  const packs = useStoredPacks();
  const [asking, setAsking] = useState(false);

  const stored = packs.data?.find((p) => p.unitId === unitId) ?? null;

  const open = useCallback(() => setAsking(true), []);
  const close = useCallback(() => setAsking(false), []);

  // Reading the device's own database: nothing to show until it answers, and a
  // failure there is not something the learner can act on.
  if (packs.isPending || packs.isError) return null;

  if (stored !== null) {
    return (
      <HStack gap={2} align="center" justify="space-between" wrap testID={`unit-pack-${unitId}`}>
        <HStack gap={1} align="center">
          <Icon name="check" size="sm" color="brand/text" />
          <Text token="label-m" color="brand/text">
            {t('offline.available')}
          </Text>
        </HStack>
        <Button
          label={t('offline.remove')}
          variant="plain"
          size="sm"
          onPress={open}
          testID={`unit-pack-remove-${unitId}`}
        />
        {asking ? (
          <RemoveSheet
            unitId={unitId}
            heading={heading}
            sizeBytes={stored.sizeBytes}
            onClose={close}
          />
        ) : null}
      </HStack>
    );
  }

  return (
    <>
      <HStack testID={`unit-pack-${unitId}`}>
        <Button
          label={t('offline.download')}
          variant="tinted"
          size="sm"
          onPress={open}
          testID={`unit-pack-download-${unitId}`}
        />
      </HStack>
      {asking ? <DownloadSheet unitId={unitId} heading={heading} onClose={close} /> : null}
    </>
  );
}

function DownloadSheet({
  unitId,
  heading,
  onClose,
}: UnitPackControlProps & { readonly onClose: () => void }): React.ReactElement {
  const { t } = useLocale();
  const queryClient = useQueryClient();
  // `08 §6` rule 1: re-checked every time the sheet opens. Failing to read it is not
  // a refusal — the server decides on the download itself (I8).
  const entitlements = useQuery({
    queryKey: ['billing', 'entitlements'],
    queryFn: fetchEntitlements,
    staleTime: 0,
    retry: 1,
  });
  const gate = entitlements.isPending ? 'pending' : downloadGate(entitlements.data);
  const manifest = useQuery({
    queryKey: ['offline', 'manifest', unitId],
    queryFn: () => fetchPackManifest(unitId),
    enabled: gate === 'allowed' || gate === 'unknown',
    staleTime: 0,
    gcTime: 0,
    retry: 1,
  });
  const download = useMutation({
    mutationFn: () => downloadUnitPack(unitId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: STORED_PACKS_QUERY_KEY });
      onClose();
    },
  });
  const confirm = useCallback(() => download.mutate(), [download]);

  const size = manifest.data === undefined ? null : packSizeLabel(manifest.data.sizeBytes);
  const error = manifest.error ?? download.error;
  const failure = error === null ? null : downloadFailureKey(error);

  if (gate === 'super_only') return <SuperOnlySheet onClose={onClose} />;

  return (
    <BottomSheet
      visible
      onClose={onClose}
      accessibilityLabel={t('offline.download')}
      testID="unit-pack-sheet"
    >
      <Stack gap={4}>
        <Text token="title-m" accessibilityRole="header">
          {t('offline.sheetTitle', { unit: heading })}
        </Text>
        {size !== null ? (
          <Text token="body-m">{t('offline.sheetBody', { size: t(size.key, { n: size.n }) })}</Text>
        ) : manifest.isPending || gate === 'pending' ? (
          <TextSkeleton lineHeight={BODY_LINE} lines={2} gap={2} />
        ) : null}
        {failure !== null ? (
          <Text token="body-m" color="danger/text">
            {t(failure)}
          </Text>
        ) : null}
        <Stack gap={2}>
          <Button
            label={t('offline.confirm')}
            onPress={confirm}
            disabled={size === null}
            loading={download.isPending}
            testID="unit-pack-confirm"
          />
          <Button label={t('offline.cancel')} variant="plain" onPress={onClose} />
        </Stack>
      </Stack>
    </BottomSheet>
  );
}

/**
 * A free learner's download sheet (AQ32, P144): offline is part of Super. There is no
 * way to buy Super in v0.1 (`20 §4`, CLAUDE.md §6), so this explains and closes.
 * TODO(spec): `08 §2.5` names no offline conversion surface (`08 §10` MQ11); when one
 * is decided, its offer goes here.
 */
function SuperOnlySheet({ onClose }: { readonly onClose: () => void }): React.ReactElement {
  const { t } = useLocale();
  return (
    <BottomSheet
      visible
      onClose={onClose}
      accessibilityLabel={t('offline.superOnlyTitle')}
      testID="unit-pack-super-only"
    >
      <Stack gap={4}>
        <Text token="title-m" accessibilityRole="header">
          {t('offline.superOnlyTitle')}
        </Text>
        <Text token="body-m">{t('offline.superOnlyBody')}</Text>
        <Button
          label={t('offline.superOnlyClose')}
          onPress={onClose}
          testID="unit-pack-super-only-close"
        />
      </Stack>
    </BottomSheet>
  );
}

/**
 * "Remove {{unit}} from this phone?": the size it frees, and that the lessons still
 * work online. Laid out like the download sheet above, so the two read as a pair.
 */
function RemoveSheet({
  unitId,
  heading,
  sizeBytes,
  onClose,
}: UnitPackControlProps & {
  readonly sizeBytes: number;
  readonly onClose: () => void;
}): React.ReactElement {
  const { t } = useLocale();
  const queryClient = useQueryClient();
  const remove = useMutation({
    mutationFn: () => removeUnitPack(unitId),
    onSuccess: async () => {
      // The sheet closes with the stored row gone, so the banner goes back to "download".
      onClose();
      await queryClient.invalidateQueries({ queryKey: STORED_PACKS_QUERY_KEY });
    },
  });
  const confirm = useCallback(() => remove.mutate(), [remove]);
  const size = packSizeLabel(sizeBytes);

  return (
    <BottomSheet
      visible
      onClose={onClose}
      accessibilityLabel={t('offline.remove')}
      testID="unit-pack-remove-sheet"
    >
      <Stack gap={4}>
        <Text token="title-m" accessibilityRole="header">
          {t('offline.removeTitle', { unit: heading })}
        </Text>
        <Text token="body-m">{t('offline.removeBody', { size: t(size.key, { n: size.n }) })}</Text>
        {remove.isError ? (
          <Text token="body-m" color="danger/text">
            {t('offline.removeFailed')}
          </Text>
        ) : null}
        <Stack gap={2}>
          <Button
            label={t('offline.removeConfirm')}
            onPress={confirm}
            loading={remove.isPending}
            testID="unit-pack-remove-confirm"
          />
          <Button label={t('offline.cancel')} variant="plain" onPress={onClose} />
        </Stack>
      </Stack>
    </BottomSheet>
  );
}
