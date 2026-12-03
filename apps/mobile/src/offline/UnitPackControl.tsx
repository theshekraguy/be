/**
 * "Download for offline" on a unit banner (`03 PA-6`, T-031c, P102). The size is
 * shown in a sheet before anything is downloaded; a stored unit says so and can be
 * pinned, so the idle prune leaves it alone.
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
  fetchPackManifest,
  listStoredPacks,
  pruneIdlePacks,
  setPackPinned,
} from './packs';
import { isNetworkFailure } from '../net/connectivity';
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
  const queryClient = useQueryClient();
  const packs = useStoredPacks();
  const [asking, setAsking] = useState(false);

  const stored = packs.data?.find((p) => p.unitId === unitId) ?? null;

  const pin = useMutation({
    mutationFn: (pinned: boolean) => setPackPinned(unitId, pinned),
    onSettled: () => queryClient.invalidateQueries({ queryKey: STORED_PACKS_QUERY_KEY }),
  });
  const togglePin = useCallback(() => {
    if (stored !== null) pin.mutate(!stored.pinned);
  }, [pin, stored]);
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
          label={stored.pinned ? t('offline.kept') : t('offline.keep')}
          variant="plain"
          size="sm"
          onPress={togglePin}
          disabled={pin.isPending}
          testID={`unit-pack-pin-${unitId}`}
        />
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
  const manifest = useQuery({
    queryKey: ['offline', 'manifest', unitId],
    queryFn: () => fetchPackManifest(unitId),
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
  // A dropped connection is worth retrying; a unit with nothing published to pack is
  // not, and telling that learner to check their internet would be a lie (P102).
  const failure =
    error === null ? null : isNetworkFailure(error) ? 'offline.failed' : 'offline.unavailable';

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
        ) : manifest.isPending ? (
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
