import { useCallback, useMemo, useState } from 'react';
import { Switch, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { FlashList } from '@shopify/flash-list';
import { layout, typography } from '@boro/tokens';
import {
  Box,
  Button,
  Card,
  HStack,
  NavBar,
  Stack,
  Text,
  TextSkeleton,
  spaceAt,
  useLocale,
  useTheme,
} from '@boro/ui';
import type { JournalEntry } from '@boro/schemas';
import { apiConfig } from '../../src/api/config';
import { getForest, getJournal } from '../../src/api/client';
import {
  FOREST_QUERY_KEY,
  forgottenRows,
  journalEntries,
  journalQueryKey,
  journalRowEstimate,
  journalSpeciesKey,
  learnedLabel,
  singleParam,
} from '../../src/forest/view';
import { sectionPending, sectionView } from '../../src/home/state';
import { isNetworkFailure } from '../../src/net/connectivity';
import { reviewErrorKey } from '../../src/review/session';

const TITLE_LINE = typography['title-s'].lineHeightBn ?? typography['title-s'].lineHeight;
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
  // Same cache entry as the বন tab — no new endpoint; species for the NavBar.
  const forest = useQuery({
    queryKey: FOREST_QUERY_KEY,
    queryFn: () => getForest(apiConfig()),
    retry: 1,
  });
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

  const speciesKey = treeId === null ? null : journalSpeciesKey(treeId, forest.data);
  const nav = (
    <NavBar
      title={speciesKey !== null ? t(speciesKey) : t('forest.journal')}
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
        <ForgottenToggle on={onlyForgotten} onChange={setOnlyForgotten} />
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

/** Same row shape as settings: label left, Switch right (`settings.tsx` SwitchRow). */
function ForgottenToggle({
  on,
  onChange,
}: {
  readonly on: boolean;
  readonly onChange: (value: boolean) => void;
}): React.ReactElement {
  const theme = useTheme();
  const { t } = useLocale();
  const title = t('forest.onlyForgotten');
  return (
    <HStack gap={3} align="center" style={{ minHeight: layout.minTouchTarget }}>
      <Stack grow>
        <Text token="title-s">{title}</Text>
      </Stack>
      <Switch
        value={on}
        onValueChange={onChange}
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
        <TextSkeleton lineHeight={TITLE_LINE} lines={1} />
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
