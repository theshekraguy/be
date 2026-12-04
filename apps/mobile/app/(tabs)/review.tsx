import { useRef } from 'react';
import { ScrollView, View } from 'react-native';
import { Link, useRouter, useScrollToTop } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { layout } from '@boro/tokens';
import {
  Button,
  Card,
  Mascot,
  ListRow,
  Stack,
  Text,
  TextSkeleton,
  TopBar,
  useLocale,
  useTheme,
} from '@boro/ui';
import { apiConfig } from '../../src/api/config';
import { getProgress } from '../../src/api/client';
import { MASCOTS } from '../../src/mascots/art';
import { dueState } from '../../src/home/state';
import { progressQueryKey } from '../../src/report/view';

/**
 * রিভিউ — a tab root (`04 §6.6`). What is due, with the one primary action to
 * start it, then the Mistake Ledger, word packs and My Words. The review session itself is a full-screen
 * flow at `/review/session`.
 */
export default function ReviewHub(): React.ReactElement {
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
  const due = progress.data !== undefined ? dueState(progress.data.dueReviews) : null;

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors['bg/page'] }}>
      <TopBar title={t('nav.review')} testID="review-top" />
      <ScrollView
        ref={scrollRef}
        contentContainerStyle={{
          paddingHorizontal: layout.gutterMobile,
          paddingBottom: layout.sectionGap,
          gap: layout.sectionGap,
        }}
      >
        <Card>
          {due === null ? (
            <TextSkeleton lineHeight={layout.minTouchTarget} lines={2} gap={3} />
          ) : due.kind === 'clear' ? (
            // `04 §6.12`: an empty state is an illustration (Ilu, `04 §1.2.1`) and one line. The way
            // forward (the ledger, word packs) is the group right below.
            <Stack gap={3} align="center" style={{ paddingVertical: layout.itemGap }}>
              <Mascot art={MASCOTS.ilu.happy} size="md" />
              <Text token="body-l" color="text/secondary" align="center">
                {t('home.nothingDue')}
              </Text>
            </Stack>
          ) : (
            <Stack gap={4}>
              <Text token="title-m">{t('home.dueCount', { count: due.count })}</Text>
              <Link href="/review/session" asChild>
                <Button variant="slab" size="lg" label={t('home.startReview')} />
              </Link>
            </Stack>
          )}
        </Card>

        <Card>
          <ListRow
            icon="review"
            label={t('mistakes.entry')}
            detail={t('review.hubLedger')}
            onPress={() => router.push('/mistakes')}
            divider
            testID="review-ledger"
          />
          {/* TODO(copy): Vocabulary Lab pack browser entry (P76). */}
          <ListRow
            icon="book"
            label={t('review.hubPacks')}
            detail={t('review.hubPacksDetail')}
            onPress={() => router.push('/vocab')}
            divider
            testID="review-packs"
          />
          {/* TODO(copy): My Words entry (T-046, P124). */}
          <ListRow
            icon="star"
            label={t('review.hubMyWords')}
            detail={t('review.hubMyWordsDetail')}
            onPress={() => router.push('/my-words')}
            testID="review-my-words"
          />
        </Card>
      </ScrollView>
    </View>
  );
}
