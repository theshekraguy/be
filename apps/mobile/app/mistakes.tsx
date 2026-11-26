import { useCallback } from 'react';
import { FlatList, View, type ListRenderItem } from 'react-native';
import { Link, useRouter } from 'expo-router';
import { useInfiniteQuery } from '@tanstack/react-query';
import { typography } from '@boro/tokens';
import {
  Box,
  Button,
  Card,
  NavBar,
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
import { sectionPending, sectionView } from '../src/home/state';
import { isNetworkFailure } from '../src/net/connectivity';
import { reviewErrorKey } from '../src/review/session';
import {
  MISTAKES_LIST_KEY,
  canPractise,
  ledgerRows,
  mistakeEmptyCopy,
  mistakeExpectedLine,
  mistakeProgressLabel,
  mistakePromptText,
} from '../src/mistakes/state';

const BODY_LINE = typography['body-m'].lineHeightBn ?? typography['body-m'].lineHeight;
const SMALL_LINE = typography['body-s'].lineHeightBn ?? typography['body-s'].lineHeight;

/**
 * How close to the end of the viewport the next page starts loading.
 * A fraction of the list, not a spacing token.
 */
const LOAD_MORE_AT = 0.5;

/**
 * Open mistakes, newest first, one page at a time — a detail screen (`04 §6.7`).
 *
 * Each card shows the exercise prompt (when the API sent one), the answer the
 * learner gave, the answer that was right, the day, and how many counted days
 * they have toward leaving the ledger (P58). Practise is a separate quiz.
 * Offline is the app's one banner (`04 §6.11`).
 */
export default function MistakeLedgerScreen(): React.ReactElement {
  const { t } = useLocale();
  const theme = useTheme();
  const router = useRouter();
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
  const view = sectionView({
    hasData: data !== undefined,
    isPending: sectionPending(data, isPending, isFetching),
    isError,
    networkFailure: isNetworkFailure(error),
  });

  const onEndReached = useCallback(() => {
    if (!hasNextPage || isFetchingNextPage || isFetchNextPageError) return;
    void fetchNextPage();
  }, [hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage]);

  const renderItem = useCallback<ListRenderItem<Mistake>>(({ item }) => {
    return <MistakeRow mistake={item} />;
  }, []);

  const showPractise = canPractise(rows.length);
  const footerNetwork = isFetchNextPageError && isNetworkFailure(error);

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors['bg/page'] }}>
      <NavBar
        title={t('mistakes.entry')}
        onBack={() => router.back()}
        backLabel={t('nav.back')}
        testID="mistakes-nav"
      />
      {view === 'skeleton' ? (
        <Box padding={5}>
          <LedgerSkeleton />
        </Box>
      ) : view === 'error' ? (
        <Box padding={5}>
          <ProblemCard error={error} onRetry={() => void refetch()} />
        </Box>
      ) : (
        <Box padding={5} style={{ flex: 1 }}>
          <Stack gap={7} style={{ flex: 1 }}>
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
                ) : isFetchNextPageError && !footerNetwork ? (
                  <FooterError error={error} onRetry={() => void fetchNextPage()} />
                ) : undefined
              }
              onEndReached={onEndReached}
              onEndReachedThreshold={LOAD_MORE_AT}
            />
          </Stack>
        </Box>
      )}
    </View>
  );
}

function rowKey(row: Mistake): string {
  return row.id;
}

function MistakeRow({ mistake }: { readonly mistake: Mistake }): React.ReactElement {
  const copy = useLocale();
  // The question heads the card so the two answers below read as its answers.
  const prompt = mistakePromptText(mistake.prompt, copy.locale);
  const correct = mistakeExpectedLine(mistake.expectedAnswer, copy);
  return (
    <Card>
      <Stack gap={2}>
        {prompt !== null ? <Text token="label-l">{prompt}</Text> : null}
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
    <Stack gap={7}>
      <Skeleton width="100%" height={spaceAt(11)} borderRadius="lg" />
      <RowSkeleton />
      <RowSkeleton />
      <RowSkeleton />
    </Stack>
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
