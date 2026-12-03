import { useCallback } from 'react';
import { FlatList, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { typography } from '@boro/tokens';
import {
  AchievementBadge,
  BADGE_SIZES,
  Box,
  Button,
  Card,
  HStack,
  NavBar,
  Skeleton,
  Stack,
  Text,
  TextSkeleton,
  spaceAt,
  useLocale,
  useTheme,
} from '@boro/ui';
import type { Achievement } from '@boro/schemas';
import { apiConfig } from '../src/api/config';
import { getAchievements } from '../src/api/client';
import { achievementStatusText, displayOrder } from '../src/achievements/order';
import { achievementTextKey } from '../src/achievements/unlocks';
import { badgeArt } from '../src/achievements/art';
import { sectionPending, sectionView } from '../src/home/state';
import { isNetworkFailure } from '../src/net/connectivity';
import { reviewErrorKey } from '../src/review/session';

const LABEL_LINE = typography['label-l'].lineHeightBn ?? typography['label-l'].lineHeight;
const BODY_LINE = typography['body-s'].lineHeightBn ?? typography['body-s'].lineHeight;

/** Two columns, as the achievements grid is specified. */
const COLUMNS = 2;

/**
 * Every achievement (`03 GM-10`) — a detail screen (`04 §6.7`). Unlocked first,
 * newest first, then locked in the server's order. The radio-off path is the
 * cached query: this screen only reads, so it has no outbox entry. Offline is
 * the app's one banner (`04 §6.11`).
 */
export default function AchievementsScreen(): React.ReactElement {
  const theme = useTheme();
  const { t } = useLocale();
  const router = useRouter();
  const list = useQuery({
    queryKey: ['achievements'],
    queryFn: () => getAchievements(apiConfig()),
    retry: 1,
  });
  const { refetch } = list;

  useFocusEffect(
    useCallback(() => {
      void refetch();
    }, [refetch]),
  );

  const view = sectionView({
    hasData: list.data !== undefined,
    isPending: sectionPending(list.data, list.isPending, list.isFetching),
    isError: list.isError,
    networkFailure: isNetworkFailure(list.error),
  });

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors['bg/page'] }}>
      <NavBar
        title={t('home.achievements')}
        onBack={() => router.back()}
        backLabel={t('nav.back')}
        testID="achievements-nav"
      />
      {view === 'skeleton' ? (
        <AchievementsSkeleton />
      ) : view === 'error' ? (
        <Box padding={5}>
          <ProblemCard error={list.error} onRetry={() => void list.refetch()} />
        </Box>
      ) : list.data !== undefined ? (
        <FlatList
          data={displayOrder(list.data.achievements)}
          keyExtractor={achievementKey}
          numColumns={COLUMNS}
          renderItem={renderAchievement}
          columnWrapperStyle={{ gap: spaceAt(3) }}
          ItemSeparatorComponent={RowGap}
          contentContainerStyle={{ padding: spaceAt(5), flexGrow: 1 }}
          style={{ flex: 1 }}
        />
      ) : (
        <AchievementsSkeleton />
      )}
    </View>
  );
}

function achievementKey(item: Achievement): string {
  return item.id;
}

function renderAchievement({ item }: { readonly item: Achievement }): React.ReactElement {
  return <AchievementCell item={item} />;
}

function RowGap(): React.ReactElement {
  return <Box style={{ height: spaceAt(4) }} />;
}

function AchievementCell({ item }: { readonly item: Achievement }): React.ReactElement {
  const copy = useLocale();
  const { t } = copy;
  const titleKey = achievementTextKey(item.key, 'title');
  const descKey = achievementTextKey(item.key, 'desc');
  const status = achievementStatusText(item.unlockedAt, copy);
  const title = titleKey === null ? status : t(titleKey);
  const label = titleKey === null ? status : t('achievement.badgeLabel', { title, status });
  return (
    <Stack gap={2} align="center" style={{ flex: 1 }}>
      <AchievementBadge
        tier={item.tier}
        category={item.category}
        locked={item.unlockedAt === null}
        size="sm"
        accessibilityLabel={label}
        art={badgeArt(item.key, item.tier)}
      />
      {titleKey !== null ? (
        <Text token="label-l" align="center">
          {t(titleKey)}
        </Text>
      ) : null}
      {descKey !== null ? (
        <Text token="body-s" color="text/secondary" align="center">
          {t(descKey)}
        </Text>
      ) : null}
      <Text token="body-s" color="text/tertiary" align="center">
        {status}
      </Text>
    </Stack>
  );
}

function ProblemCard({
  error,
  onRetry,
}: {
  readonly error: unknown;
  readonly onRetry: () => void;
}): React.ReactElement {
  const { t } = useLocale();
  return (
    <Card>
      <Stack gap={3}>
        <Text token="body-m">{t(reviewErrorKey(error))}</Text>
        <Button label={t('error.retry')} onPress={onRetry} />
      </Stack>
    </Card>
  );
}

function AchievementsSkeleton(): React.ReactElement {
  return (
    <View style={{ flex: 1, padding: spaceAt(5) }}>
      <Stack gap={4}>
        <SkeletonRow />
        <SkeletonRow />
      </Stack>
    </View>
  );
}

function SkeletonRow(): React.ReactElement {
  return (
    <HStack gap={3}>
      <CellSkeleton />
      <CellSkeleton />
    </HStack>
  );
}

function CellSkeleton(): React.ReactElement {
  return (
    <Stack gap={2} align="center" style={{ flex: 1 }}>
      <Skeleton width={BADGE_SIZES.sm} height={BADGE_SIZES.sm} borderRadius="pill" />
      <TextSkeleton lineHeight={LABEL_LINE} lines={1} />
      <TextSkeleton lineHeight={BODY_LINE} lines={2} gap={2} />
    </Stack>
  );
}
