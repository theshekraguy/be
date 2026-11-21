import { useCallback, useMemo, useState } from 'react';
import { View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useInfiniteQuery } from '@tanstack/react-query';
import { FlashList } from '@shopify/flash-list';
import { typography } from '@boro/tokens';
import {
  Box,
  Button,
  Card,
  NavBar,
  Pressable,
  Skeleton,
  Stack,
  Text,
  TextSkeleton,
  spaceAt,
  useLocale,
  useTheme,
} from '@boro/ui';
import type { JournalEntry } from '@boro/schemas';
import { apiConfig } from '../../src/api/config';
import { getJournal } from '../../src/api/client';
import {
  forgottenRows,
  journalEntries,
  journalQueryKey,
  journalRowEstimate,
  learnedLabel,
  singleParam,
} from '../../src/forest/view';
import { sectionPending, sectionView } from '../../src/home/state';
import { isNetworkFailure } from '../../src/net/connectivity';
import { reviewErrorKey } from '../../src/review/session';

const BODY_LINE = typography['body-m'].lineHeightBn ?? typography['body-m'].lineHeight;
const SMALL_LINE = typography['body-s'].lineHeightBn ?? typography['body-s'].lineHeight;

/**
 * How close to the end of the viewport the next page starts loading.
 * A fraction of the list, not a spacing token.
 */
const LOAD_MORE_AT = 0.5;

/**
 * One tree's word journal (`03 §7.5`) — a detail screen (`04 §6.7`), newest first.
 *
 * Read-only, so there is no outbox entry (I2). The forgotten toggle filters
 * rows already loaded (`forgottenRows`). Tapping a row does nothing: there is
 * no word card on this screen. Offline is the app's one banner (`04 §6.11`).
 */
export default function JournalScreen(): React.ReactElement {
  const { t } = useLocale();
  const theme = useTheme();
  const router = useRouter();
  const params = useLocalSearchParams<{ treeId: string | string[] }>();
  const treeId = singleParam(params.treeId);
  const journal = useInfiniteQuery({
    queryKey: journalQueryKey(treeId ?? ''),
    queryFn: ({ pageParam }) => {
      if (treeId === null) throw new Error('missing tree');
      return getJournal(apiConfig(), treeId, pageParam);
    },
    enabled: treeId !== null,
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    retry: 1,
  });
  const { refetch } = journal;

  useFocusEffect(
    useCallback(() => {
      if (treeId === null) return;
      void refetch();
    }, [refetch, treeId]),
  );

  const nav = (
    <NavBar
      title={t('forest.journal')}
      onBack={() => router.back()}
      backLabel={t('nav.back')}
      testID="journal-nav"
    />
  );

  if (treeId === null) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.colors['bg/page'] }}>
        {nav}
        <Box padding={5}>
          {/* TODO(spec): this route is only built with an id. */}
          <Text token="body-m">{t('forest.journalEmpty')}</Text>
        </Box>
      </View>
    );
  }

  const {
    data,
    error,
    hasNextPage,
    isPending,
    isFetching,
    isFetchingNextPage,
    isFetchNextPageError,
    isError,
    fetchNextPage,
  } = journal;

  const view = sectionView({
    hasData: data !== undefined,
    isPending: sectionPending(data, isPending, isFetching),
    isError,
    networkFailure: isNetworkFailure(error),
  });

  // A failed next page keeps the rows and shows a footer. Only a first load
  // with nothing to show replaces the list (same split as the mistake ledger).
  return (
    <View style={{ flex: 1, backgroundColor: theme.colors['bg/page'] }}>
      {nav}
      {view === 'skeleton' ? (
        <JournalSkeleton />
      ) : view === 'error' ? (
        <Box padding={5}>
          <ProblemCard error={error} onRetry={() => void refetch()} />
        </Box>
      ) : data !== undefined ? (
        <JournalList
          pages={data.pages}
          hasNextPage={hasNextPage}
          isFetchingNextPage={isFetchingNextPage}
          isFetchNextPageError={isFetchNextPageError}
          error={error}
          fetchNextPage={() => void fetchNextPage()}
        />
      ) : (
        <JournalSkeleton />
      )}
    </View>
  );
}

function JournalList({
  pages,
  hasNextPage,
  isFetchingNextPage,
  isFetchNextPageError,
  error,
  fetchNextPage,
}: {
  readonly pages: readonly { readonly data: readonly JournalEntry[] }[];
  readonly hasNextPage: boolean;
  readonly isFetchingNextPage: boolean;
  readonly isFetchNextPageError: boolean;
  readonly error: unknown;
  readonly fetchNextPage: () => void;
}): React.ReactElement {
  const theme = useTheme();
  const [onlyForgotten, setOnlyForgotten] = useState(false);
  const onToggle = useCallback(() => {
    setOnlyForgotten((value) => !value);
  }, []);
  const rows = useMemo(
    () => forgottenRows(journalEntries(pages), onlyForgotten),
    [pages, onlyForgotten],
  );

  const onEndReached = useCallback(() => {
    if (!hasNextPage || isFetchingNextPage || isFetchNextPageError) return;
    fetchNextPage();
  }, [hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage]);

  const footerNetwork = isFetchNextPageError && isNetworkFailure(error);

  return (
    <Box padding={5} style={{ flex: 1 }}>
      <Stack gap={7} style={{ flex: 1 }}>
        <ForgottenToggle on={onlyForgotten} onToggle={onToggle} />
        {/* FlashList 2 has no `estimatedItemSize`. The row `minHeight` is that size. */}
        <FlashList
          data={rows}
          renderItem={renderJournalRow}
          keyExtractor={journalKey}
          getItemType={journalItemType}
          extraData={onlyForgotten}
          ListEmptyComponent={onlyForgotten ? <ForgottenNone /> : <EmptyJournal />}
          ListFooterComponent={
            isFetchingNextPage ? (
              <FooterSkeleton />
            ) : isFetchNextPageError && !footerNetwork ? (
              <FooterError error={error} onRetry={fetchNextPage} />
            ) : undefined
          }
          onEndReached={onEndReached}
          onEndReachedThreshold={LOAD_MORE_AT}
          style={{ flex: 1, backgroundColor: theme.colors['bg/page'] }}
        />
      </Stack>
    </Box>
  );
}

function journalItemType(entry: JournalEntry): 'forgotten' | 'word' {
  return entry.forgotten ? 'forgotten' : 'word';
}

function journalKey(entry: JournalEntry): string {
  return entry.wordId;
}

function renderJournalRow({ item }: { readonly item: JournalEntry }): React.ReactElement {
  return <JournalRow entry={item} />;
}

function JournalRow({ entry }: { readonly entry: JournalEntry }): React.ReactElement {
  const copy = useLocale();
  const { t } = copy;
  return (
    <View style={{ paddingBottom: spaceAt(3), minHeight: journalRowEstimate(entry.forgotten) }}>
      {/* A tap does nothing. The word card is a later task. */}
      <Card>
        <Stack gap={2}>
          <Text token="body-m">{entry.lemma}</Text>
          {/* glossBn is Bangla, so Text takes lineHeightBn (CLAUDE.md §8). */}
          <Text token="body-m">{entry.glossBn}</Text>
          <Text token="body-s" color="text/secondary">
            {learnedLabel(entry.maturedAt, copy)}
          </Text>
          {entry.forgotten ? (
            <Text token="label-s" color="brand/text">
              {t('forest.forgottenTag')}
            </Text>
          ) : null}
        </Stack>
      </Card>
    </View>
  );
}

function ForgottenToggle({
  on,
  onToggle,
}: {
  readonly on: boolean;
  readonly onToggle: () => void;
}): React.ReactElement {
  const { t } = useLocale();
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityLabel={t('forest.onlyForgotten')}
      accessibilityState={{ checked: on }}
      onPress={onToggle}
      style={{ alignSelf: 'stretch' }}
    >
      <Box
        paddingX={4}
        paddingY={2}
        borderRadius="pill"
        borderColor={on ? 'brand/text' : 'border/strong'}
        background={on ? 'bg/surface-sunken' : 'bg/surface'}
      >
        <Text token="body-s" color={on ? 'brand/text' : 'text/secondary'}>
          {t('forest.onlyForgotten')}
        </Text>
      </Box>
    </Pressable>
  );
}

/** Filter is on and nothing loaded matches. A line, not an error. */
function ForgottenNone(): React.ReactElement {
  const { t } = useLocale();
  return <Text token="body-m">{t('forest.forgottenNone')}</Text>;
}

function EmptyJournal(): React.ReactElement {
  const { t } = useLocale();
  return (
    <Card>
      <Text token="body-m">{t('forest.journalEmpty')}</Text>
    </Card>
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

function FooterError({
  error,
  onRetry,
}: {
  readonly error: unknown;
  readonly onRetry: () => void;
}): React.ReactElement {
  return (
    <Box style={{ marginTop: spaceAt(3) }}>
      <ProblemCard error={error} onRetry={onRetry} />
    </Box>
  );
}

function FooterSkeleton(): React.ReactElement {
  return (
    <Box style={{ marginTop: spaceAt(3) }}>
      <RowSkeleton />
    </Box>
  );
}

function JournalSkeleton(): React.ReactElement {
  return (
    <Box padding={5}>
      <Stack gap={7}>
        <Skeleton width="100%" height={spaceAt(8)} borderRadius="pill" />
        <Stack gap={3}>
          <RowSkeleton />
          <RowSkeleton />
          <RowSkeleton />
        </Stack>
      </Stack>
    </Box>
  );
}

function RowSkeleton(): React.ReactElement {
  return (
    <Card>
      <Stack gap={2}>
        <TextSkeleton lineHeight={BODY_LINE} lines={2} gap={2} />
        <TextSkeleton lineHeight={SMALL_LINE} lines={2} gap={2} />
      </Stack>
    </Card>
  );
}
