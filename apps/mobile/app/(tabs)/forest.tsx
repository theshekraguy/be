import { useCallback, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useFocusEffect, useRouter, type Href } from 'expo-router';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { palette, typography } from '@boro/tokens';
import {
  BottomSheet,
  Box,
  Button,
  Card,
  HStack,
  Stack,
  Text,
  TextSkeleton,
  ThemeProvider,
  TopBar,
  spaceAt,
  useLocale,
  useTheme,
} from '@boro/ui';
import type { ForestResponse, Tree } from '@boro/schemas';
import { apiConfig } from '../../src/api/config';
import { getForest, getJournal, getProgress } from '../../src/api/client';
import { ForestScene, ForestSceneSkeleton } from '../../src/forest/scene';
import {
  FOREST_QUERY_KEY,
  forestScoreLabel,
  journalEntries,
  journalQueryKey,
  maturedCountLabel,
  sheetWords,
  treeCard,
} from '../../src/forest/view';
import { canShareForest } from '../../src/forest/share/card';
import { ShareSheet, emitShareCardOpened } from '../../src/forest/share/ShareSheet';
import { sectionPending, sectionView } from '../../src/home/state';
import { isNetworkFailure } from '../../src/net/connectivity';
import { reviewErrorKey } from '../../src/review/session';

const BODY_LINE = typography['body-m'].lineHeightBn ?? typography['body-m'].lineHeight;

/**
 * The বন tab (`03 §7.5`, §7.7) — a tab root (`04 §6.7`). The forest fills the
 * screen and is the whole tab: the trees stand still, the water moves softly,
 * and tapping a tree opens a sheet with what it learned (founder direction
 * 2026-11-26, P82). The full journal is one tap further.
 *
 * Deep water in both themes (`04 §8`), so the bar and caption over it use the
 * dark theme. The sheets keep the learner's own theme.
 *
 * Read-only forest data needs no outbox entry (I2), nor does the on-device share
 * card. Offline is the app's one banner (`04 §6.11`).
 */
export default function ForestScreen(): React.ReactElement {
  const { t } = useLocale();
  const theme = useTheme();
  const router = useRouter();
  const forest = useQuery({
    queryKey: FOREST_QUERY_KEY,
    queryFn: () => getForest(apiConfig()),
    retry: 1,
  });
  const { refetch } = forest;

  useFocusEffect(
    useCallback(() => {
      void refetch();
    }, [refetch]),
  );

  const [openTreeId, setOpenTreeId] = useState<string | null>(null);
  const [shareOpen, setShareOpen] = useState(false);
  const tzOffsetMinutes = -new Date().getTimezoneOffset();
  const progress = useQuery({
    queryKey: ['me', 'progress', tzOffsetMinutes],
    queryFn: () => getProgress(apiConfig(), tzOffsetMinutes),
    retry: 1,
  });

  const view = sectionView({
    hasData: forest.data !== undefined,
    isPending: sectionPending(forest.data, forest.isPending, forest.isFetching),
    isError: forest.isError,
    networkFailure: isNetworkFailure(forest.error),
  });
  const data = forest.data;
  const showShare = data !== undefined && canShareForest(data);
  const openTree = data?.trees.find((tree) => tree.id === openTreeId);

  const onShare = useCallback(() => {
    if (data === undefined || !canShareForest(data)) return;
    emitShareCardOpened(data.trees.length);
    setShareOpen(true);
  }, [data]);

  const onAllWords = useCallback(
    (treeId: string) => {
      setOpenTreeId(null);
      router.push(`/forest/${treeId}` as Href);
    },
    [router],
  );

  return (
    <View style={styles.root}>
      <ThemeProvider
        appearance="dark"
        lite={theme.lite}
        reduceMotion={theme.reduceMotion}
        fontScale={theme.fontScale}
      >
        {view === 'error' ? (
          <>
            <ForestSceneSkeleton />
            <View style={styles.centre}>
              <Box padding={5}>
                <ProblemCard error={forest.error} onRetry={() => void forest.refetch()} />
              </Box>
            </View>
          </>
        ) : view !== 'skeleton' && data !== undefined ? (
          <>
            <ForestScene forest={data} onOpenTree={setOpenTreeId} />
            <ForestCaption data={data} />
          </>
        ) : (
          <ForestSceneSkeleton />
        )}
        <View style={styles.top} pointerEvents="box-none">
          <TopBar
            title={t('nav.forest')}
            testID="forest-top"
            {...(showShare
              ? {
                  right: (
                    <Button
                      variant="secondary"
                      size="sm"
                      label={t('forest.share')}
                      onPress={onShare}
                      testID="forest-share-open"
                    />
                  ),
                }
              : {})}
          />
        </View>
      </ThemeProvider>

      {openTree !== undefined ? (
        <TreeSheet tree={openTree} onClose={() => setOpenTreeId(null)} onAllWords={onAllWords} />
      ) : null}
      {data !== undefined ? (
        <ShareSheet
          visible={shareOpen}
          forest={data}
          progress={progress.data}
          onClose={() => setShareOpen(false)}
        />
      ) : null}
    </View>
  );
}

/** Score and the forest's word total, quiet at the foot of the water. */
function ForestCaption({ data }: { readonly data: ForestResponse }): React.ReactElement | null {
  const copy = useLocale();
  if (data.trees.length === 0) return null;
  return (
    <View style={styles.caption} pointerEvents="none">
      <Text token="body-s" align="center" color="text/secondary">
        {`${forestScoreLabel(data.forestScore, copy)} · ${maturedCountLabel(data.totalMaturedWords, copy)}`}
      </Text>
    </View>
  );
}

/**
 * What one tree learned: its facts, then its newest words, then the way into
 * the whole journal. Shares the journal screen's cache entry, so opening
 * "all words" after this is instant.
 */
function TreeSheet({
  tree,
  onClose,
  onAllWords,
}: {
  readonly tree: Tree;
  readonly onClose: () => void;
  readonly onAllWords: (treeId: string) => void;
}): React.ReactElement {
  const copy = useLocale();
  const { t } = copy;
  const model = useMemo(() => treeCard(tree, copy), [tree, copy]);
  const journal = useInfiniteQuery({
    queryKey: journalQueryKey(tree.id),
    queryFn: ({ pageParam }) => getJournal(apiConfig(), tree.id, pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    retry: 1,
  });
  const words = sheetWords(journalEntries(journal.data?.pages ?? []));

  return (
    <BottomSheet
      visible
      onClose={onClose}
      accessibilityLabel={t(model.speciesKey)}
      testID="forest-tree-sheet"
    >
      <Stack gap={4}>
        <Stack gap={1}>
          <Text token="title-m" accessibilityRole="header">
            {t(model.speciesKey)}
          </Text>
          <Text token="body-m">{`${model.stageLabel} · ${t(model.vigourKey)}`}</Text>
          <Text token="body-s" color="text/secondary">
            {`${model.dateLabel} · ${t(model.statusKey)}`}
          </Text>
        </Stack>

        <Stack gap={2}>
          <Text token="label-l">{model.wordCountLabel}</Text>
          {journal.isPending ? (
            <TextSkeleton lineHeight={BODY_LINE} lines={3} gap={2} />
          ) : words.length === 0 ? (
            <Text token="body-m" color="text/secondary">
              {t('forest.journalEmpty')}
            </Text>
          ) : (
            words.map((word) => (
              <HStack key={word.wordId} gap={2} align="flex-start">
                <Text token="label-l">{word.lemma}</Text>
                {/* glossBn is Bangla, so Text takes lineHeightBn (CLAUDE.md §8). An
                    unreviewed sense has none yet (I6): the lemma stands alone. */}
                {word.glossBn.length > 0 ? (
                  <Text token="body-m" color="text/secondary" style={styles.gloss}>
                    {word.glossBn}
                  </Text>
                ) : null}
              </HStack>
            ))
          )}
        </Stack>

        <Button
          label={t('forest.sheet.allWords')}
          onPress={() => onAllWords(tree.id)}
          testID="forest-tree-sheet-all"
        />
      </Stack>
    </BottomSheet>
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

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: palette.meghna[900],
  },
  top: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
  },
  centre: {
    ...StyleSheet.absoluteFill,
    justifyContent: 'center',
  },
  gloss: {
    flexShrink: 1,
  },
  caption: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: spaceAt(3),
  },
});
