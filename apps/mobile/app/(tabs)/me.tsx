import { useRef } from 'react';
import { ScrollView, View } from 'react-native';
import { useRouter, useScrollToTop } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { layout } from '@boro/tokens';
import {
  Card,
  ListRow,
  RankInsignia,
  Stack,
  Text,
  TextSkeleton,
  TopBar,
  useLocale,
  useTheme,
} from '@boro/ui';
import { apiConfig } from '../../src/api/config';
import { getAchievements, getProgress, getReport } from '../../src/api/client';
import { rankProps } from '../../src/home/state';
import { progressQueryKey, reportQueryKey } from '../../src/report/view';

/**
 * আমি — a tab root (`04 §6.10`): everything about the learner, as one grouped
 * list. The rank and this week's report at the top, then the Notebook and
 * achievements, then settings and account. Every row is the same `ListRow` — no row is styled
 * differently from its siblings.
 */
export default function Me(): React.ReactElement {
  const { t } = useLocale();
  const theme = useTheme();
  const router = useRouter();
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  useScrollToTop(scrollRef);
  const tzOffsetMinutes = -new Date().getTimezoneOffset();

  const progress = useQuery({
    queryKey: progressQueryKey(tzOffsetMinutes),
    queryFn: () => getProgress(apiConfig(), tzOffsetMinutes),
    retry: 1,
  });
  const report = useQuery({
    queryKey: reportQueryKey('week', tzOffsetMinutes),
    queryFn: () => getReport(apiConfig(), 'week', tzOffsetMinutes),
    retry: 1,
  });
  const achievements = useQuery({
    queryKey: ['achievements'],
    queryFn: () => getAchievements(apiConfig()),
    retry: 1,
  });

  const badge = progress.data !== undefined ? rankProps(progress.data.level) : null;
  const unlocked =
    achievements.data?.achievements.filter((item) => item.unlockedAt !== null).length ?? null;

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors['bg/page'] }}>
      <TopBar title={t('nav.me')} testID="me-top" />
      <ScrollView
        ref={scrollRef}
        contentContainerStyle={{
          paddingHorizontal: layout.gutterMobile,
          paddingBottom: layout.sectionGap,
          gap: layout.sectionGap,
        }}
      >
        <Card>
          {badge !== null ? (
            <Stack gap={3}>
              <RankInsignia rank={badge.rank} pips={badge.pips} size="lg" />
              <Text token="body-s" color="text/secondary">
                {t('home.rankExplain')}
              </Text>
            </Stack>
          ) : (
            <TextSkeleton lineHeight={layout.minTouchTarget} lines={2} gap={3} />
          )}
        </Card>

        <Card>
          <ListRow
            icon="chart"
            label={t('home.report')}
            detail={
              report.data !== undefined
                ? `${t('me.reportWeek')} · ${t('me.reportLine', {
                    xp: report.data.xpTotal,
                    lessons: report.data.lessonsCompleted,
                    minutes: report.data.minutesStudied,
                  })}`
                : t('me.reportWeek')
            }
            onPress={() => router.push('/report')}
            divider
            testID="me-report"
          />
          {/* TODO(copy): the Notebook, where `01 §5` puts it — between reports and achievements (P129). */}
          <ListRow
            icon="book"
            label={t('notebook.title')}
            detail={t('notebook.entryDetail')}
            onPress={() => router.push('/notebook')}
            divider
            testID="me-notebook"
          />
          <ListRow
            icon="trophy"
            label={t('home.achievements')}
            {...(unlocked !== null
              ? { value: t('me.achievementsCount', { count: unlocked }) }
              : {})}
            onPress={() => router.push('/achievements')}
            testID="me-achievements"
          />
        </Card>

        <Card>
          <ListRow
            icon="settings"
            label={t('settings.title')}
            onPress={() => router.push('/settings')}
            divider
            testID="me-settings"
          />
          <ListRow
            icon="shield"
            label={t('account.entry')}
            onPress={() => router.push('/account')}
            testID="me-account"
          />
        </Card>
      </ScrollView>
    </View>
  );
}
