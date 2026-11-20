import { useCallback } from 'react';
import { FlatList, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { typography } from '@boro/tokens';
import {
  AchievementBadge,
  BADGE_SIZES,
  Box,
  Button,
  Card,
  HStack,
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
import { sectionBroken, sectionPending } from '../src/home/state';
import { reviewErrorKey } from '../src/review/session';

const TITLE_LINE = typography['title-m'].lineHeightBn ?? typography['title-m'].lineHeight;
const LABEL_LINE = typography['label-l'].lineHeightBn ?? typography['label-l'].lineHeight;
const BODY_LINE = typography['body-s'].lineHeightBn ?? typography['body-s'].lineHeight;

/** Two columns, as the achievements grid is specified. */
const COLUMNS = 2;

/**
 * Every achievement (`03 GM-10`). Unlocked first, newest first, then locked in
 * the server's order. The radio-off path is the cached query: this screen only
 * reads, so it has no outbox entry.
 */
export default function AchievementsScreen(): React.ReactElement {
  const theme = useTheme();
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

  if (sectionPending(list.data, list.isPending, list.isFetching)) {
    return <AchievementsSkeleton />;
  }
  if (list.data === undefined || sectionBroken(list.isError, list.data)) {
    return (
      <Frame>
        <ProblemCard error={list.error} onRetry={() => void list.refetch()} />
      </Frame>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors['bg/page'] }}>
      <FlatList
        data={displayOrder(list.data.achievements)}
        keyExtractor={achievementKey}
        numColumns={COLUMNS}
        renderItem={renderAchievement}
        ListHeaderComponent={Header}
        columnWrapperStyle={{ gap: spaceAt(3) }}
        ItemSeparatorComponent={RowGap}
        contentContainerStyle={{ padding: spaceAt(5), flexGrow: 1 }}
        style={{ flex: 1 }}
      />
    </View>
  );
}

function achievementKey(item: Achievement): string {
  return item.id;
}

function renderAchievement({ item }: { readonly item: Achievement }): React.ReactElement {
  return <AchievementCell item={item} />;
}

function Header(): React.ReactElement {
  const { t } = useLocale();
  return (
    <Box paddingY={2}>
      <Text token="title-m" accessibilityRole="header">
        {t('home.achievements')}
      </Text>
    </Box>
  );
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

function Frame({ children }: { readonly children: React.ReactNode }): React.ReactElement {
  const theme = useTheme();
  return (
    <View style={{ flex: 1, backgroundColor: theme.colors['bg/page'] }}>
      <Box padding={5}>{children}</Box>
    </View>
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
  const theme = useTheme();
  return (
    <View style={{ flex: 1, backgroundColor: theme.colors['bg/page'], padding: spaceAt(5) }}>
      <Stack gap={4}>
        <TextSkeleton lineHeight={TITLE_LINE} lines={1} />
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
