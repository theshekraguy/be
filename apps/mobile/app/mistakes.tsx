import { useCallback } from 'react';
import { FlatList, View, type ListRenderItem } from 'react-native';
import { Link } from 'expo-router';
import { useInfiniteQuery } from '@tanstack/react-query';
import { typography } from '@boro/tokens';
import {
  Box,
  Button,
  Card,
  Skeleton,
  Stack,
  Text,
  TextSkeleton,
  spaceAt,
  useLocale,
  useTheme,
} from '@boro/ui';
import type { Mistake } from '@boro/schemas';
import { apiConfig } from '../src/api/config';
import { getMistakes } from '../src/api/client';
import { learnerCopy, learnerDate } from '../src/copy';
import { reviewErrorKey } from '../src/review/session';
import {
  MISTAKES_LIST_KEY,
  canPractise,
  ledgerRows,
  mistakeEmptyCopy,
  mistakeExpectedLine,
  mistakeProgressLabel,
} from '../src/mistakes/state';

const TITLE_LINE = typography['title-m'].lineHeightBn ?? typography['title-m'].lineHeight;
const BODY_LINE = typography['body-m'].lineHeightBn ?? typography['body-m'].lineHeight;
const SMALL_LINE = typography['body-s'].lineHeightBn ?? typography['body-s'].lineHeight;

/**
 * How close to the end of the viewport the next page starts loading.
 * A fraction of the list, not a spacing token.
 */
const LOAD_MORE_AT = 0.5;

/**
 * Open mistakes, newest first, one page at a time.
 *
 * The prompt is not on the row — the list shows the answer the learner gave,
 * the answer that was right, the day, and how many counted days they have
 * toward leaving the ledger (P58). Practise is a separate quiz.
 */
export default function MistakeLedgerScreen(): React.ReactElement {
  const { t } = useLocale();
  const ledger = useInfiniteQuery({
    queryKey: MISTAKES_LIST_KEY,
    queryFn: ({ pageParam }) => getMistakes(apiConfig(), pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    retry: 1,
  });
  const {
    data,
    error,
    refetch,
    hasNextPage,
    isPending,
    isFetching,
    isError,
    isFetchingNextPage,
    isFetchNextPageError,
    fetchNextPage,
  } = ledger;

  const rows = ledgerRows(data?.pages ?? []);
  const loading = data === undefined && (isPending || isFetching);

  const onEndReached = useCallback(() => {
    if (!hasNextPage || isFetchingNextPage || isFetchNextPageError) return;
    void fetchNextPage();
  }, [hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage]);

  const renderItem = useCallback<ListRenderItem<Mistake>>(({ item }) => {
    return <MistakeRow mistake={item} />;
  }, []);

  if (loading) {
    return (
      <Screen>
        <LedgerSkeleton />
      </Screen>
    );
  }

  if (isError && data === undefined) {
    return (
      <Screen>
        <ProblemCard error={error} onRetry={() => void refetch()} />
      </Screen>
    );
  }

  const showPractise = canPractise(rows.length);

  return (
    <Screen>
      <Text token="title-m" accessibilityRole="header">
        {t('mistakes.entry')}
      </Text>
      {showPractise ? (
        <Link href="/mistakes/retry" asChild>
          <Button size="lg" label={t('mistakes.practise')} />
        </Link>
      ) : null}
      <FlatList
        style={{ flex: 1 }}
        data={rows}
        keyExtractor={rowKey}
        renderItem={renderItem}
        ItemSeparatorComponent={RowSeparator}
        ListEmptyComponent={EmptyLedger}
        ListFooterComponent={
          isFetchingNextPage ? (
            <FooterSkeleton />
          ) : isFetchNextPageError ? (
            <FooterError error={error} onRetry={() => void fetchNextPage()} />
          ) : undefined
        }
        onEndReached={onEndReached}
        onEndReachedThreshold={LOAD_MORE_AT}
      />
    </Screen>
  );
}

function rowKey(row: Mistake): string {
  return row.id;
}

function MistakeRow({ mistake }: { readonly mistake: Mistake }): React.ReactElement {
  const copy = useLocale();
  const correct = mistakeExpectedLine(mistake.expectedAnswer, copy);
  return (
    <Card>
      <Stack gap={2}>
        <Text token="body-m">
          {learnerCopy(copy, 'mistakes.yourAnswer', { answer: mistake.givenAnswer })}
        </Text>
        {correct !== null ? <Text token="body-m">{correct}</Text> : null}
        <Text token="body-s" color="text/secondary">
          {learnerDate(copy, mistake.occurredAt)}
        </Text>
        <Text token="body-s" color="text/tertiary">
          {mistakeProgressLabel(mistake.consecutiveCorrects, copy)}
        </Text>
      </Stack>
    </Card>
  );
}

function EmptyLedger(): React.ReactElement {
  const copy = useLocale();
  return (
    <Card>
      <Text token="body-m">{mistakeEmptyCopy(copy)}</Text>
    </Card>
  );
}

function RowSeparator(): React.ReactElement {
  return <Box style={{ height: spaceAt(3) }} />;
}

function Screen({ children }: { readonly children: React.ReactNode }): React.ReactElement {
  const theme = useTheme();
  return (
    <View style={{ flex: 1, backgroundColor: theme.colors['bg/page'] }}>
      <Box padding={5} style={{ flex: 1 }}>
        <Stack gap={7} style={{ flex: 1 }}>
          {children}
        </Stack>
      </Box>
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

function LedgerSkeleton(): React.ReactElement {
  return (
    <>
      <TextSkeleton lineHeight={TITLE_LINE} lines={1} />
      <Skeleton width="100%" height={spaceAt(11)} borderRadius="lg" />
      <RowSkeleton />
      <RowSkeleton />
      <RowSkeleton />
    </>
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
