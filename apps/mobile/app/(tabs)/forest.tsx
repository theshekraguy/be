import { useCallback, useMemo } from 'react';
import { View } from 'react-native';
import { Link, useFocusEffect, type Href } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { FlashList } from '@shopify/flash-list';
import { typography } from '@boro/tokens';
import {
  Box,
  Button,
  Card,
  Pressable,
  Stack,
  Text,
  TextSkeleton,
  spaceAt,
  useLocale,
  useTheme,
} from '@boro/ui';
import type { ForestResponse } from '@boro/schemas';
import { apiConfig } from '../../src/api/config';
import { getForest } from '../../src/api/client';
import {
  FOREST_QUERY_KEY,
  TREE_CARD_ESTIMATE,
  forestCards,
  forestScoreLabel,
  maturedCountLabel,
  treeSummary,
  type TreeCardModel,
} from '../../src/forest/view';
import { sectionBroken, sectionPending } from '../../src/home/state';
import { reviewErrorKey } from '../../src/review/session';

const TITLE_LINE = typography['title-m'].lineHeightBn ?? typography['title-m'].lineHeight;
const TITLE_S = typography['title-s'].lineHeightBn ?? typography['title-s'].lineHeight;
const BODY_LINE = typography['body-m'].lineHeightBn ?? typography['body-m'].lineHeight;
const SMALL_LINE = typography['body-s'].lineHeightBn ?? typography['body-s'].lineHeight;

/**
 * The forest as a list (`03 §7.5`). Home opens this from the tree widget.
 *
 * Read-only, so there is no outbox entry (I2). The same `['forest']` query as
 * home. Vigour on a card is a word, never a number (I4).
 */
export default function ForestScreen(): React.ReactElement {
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

  if (sectionPending(forest.data, forest.isPending, forest.isFetching)) return <ForestSkeleton />;
  if (forest.data === undefined || sectionBroken(forest.isError, forest.data)) {
    return (
      <Frame>
        <ProblemCard error={forest.error} onRetry={() => void forest.refetch()} />
      </Frame>
    );
  }
  return <ForestList data={forest.data} />;
}

function ForestList({ data }: { readonly data: ForestResponse }): React.ReactElement {
  const theme = useTheme();
  const copy = useLocale();
  const cards = useMemo(() => forestCards(data.trees, copy), [data.trees, copy]);
  const score = forestScoreLabel(data.forestScore, copy);
  const words = maturedCountLabel(data.totalMaturedWords, copy);

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors['bg/page'] }}>
      <FlashList
        data={cards}
        renderItem={renderTree}
        keyExtractor={treeKey}
        ListHeaderComponent={<ForestHeader score={score} words={words} />}
        ListEmptyComponent={EmptyForest}
        ListFooterComponent={ListEndGap}
        style={{ flex: 1 }}
      />
    </View>
  );
}

function treeKey(row: TreeCardModel): string {
  return row.id;
}

function renderTree({ item }: { readonly item: TreeCardModel }): React.ReactElement {
  return <TreeRow model={item} />;
}

function ForestHeader({
  score,
  words,
}: {
  readonly score: string;
  readonly words: string;
}): React.ReactElement {
  const { t } = useLocale();
  return (
    <Box paddingX={5} style={{ paddingTop: spaceAt(5), paddingBottom: spaceAt(4) }}>
      <Stack gap={3}>
        <Text token="title-m" accessibilityRole="header">
          {t('forest.title')}
        </Text>
        <Text token="body-m">{score}</Text>
        <Text token="body-m">{words}</Text>
      </Stack>
    </Box>
  );
}

function TreeRow({ model }: { readonly model: TreeCardModel }): React.ReactElement {
  const copy = useLocale();
  const { t } = copy;
  return (
    <View
      style={{
        paddingHorizontal: spaceAt(5),
        paddingBottom: spaceAt(3),
        minHeight: TREE_CARD_ESTIMATE,
      }}
    >
      <Link href={`/forest/${model.id}` as Href} asChild>
        <Pressable accessibilityRole="link" accessibilityLabel={treeSummary(model, copy)}>
          <Card>
            <Stack gap={2}>
              <Text token="title-s">{t(model.speciesKey)}</Text>
              <Text token="body-m">{model.stageLabel}</Text>
              <Text token="body-m">{model.wordCountLabel}</Text>
              <Text token="body-s" color="text/secondary">
                {model.dateLabel}
              </Text>
              <Text token="body-s">{t(model.statusKey)}</Text>
              <Text token="body-s" color="text/secondary">
                {t(model.vigourKey)}
              </Text>
            </Stack>
          </Card>
        </Pressable>
      </Link>
    </View>
  );
}

function EmptyForest(): React.ReactElement {
  const { t } = useLocale();
  return (
    <Box paddingX={5}>
      <Text token="body-m">{t('forest.noTree')}</Text>
    </Box>
  );
}

function ListEndGap(): React.ReactElement {
  return <Box style={{ height: spaceAt(5) }} />;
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

function ForestSkeleton(): React.ReactElement {
  const theme = useTheme();
  return (
    <View style={{ flex: 1, backgroundColor: theme.colors['bg/page'], padding: spaceAt(5) }}>
      <Stack gap={4}>
        <Stack gap={3}>
          <TextSkeleton lineHeight={TITLE_LINE} lines={1} />
          <TextSkeleton lineHeight={BODY_LINE} lines={2} gap={3} />
        </Stack>
        <Stack gap={3}>
          <CardSkeleton />
          <CardSkeleton />
        </Stack>
      </Stack>
    </View>
  );
}

function CardSkeleton(): React.ReactElement {
  return (
    <Card>
      <Stack gap={2}>
        <TextSkeleton lineHeight={TITLE_S} lines={1} />
        <TextSkeleton lineHeight={BODY_LINE} lines={2} gap={2} />
        <TextSkeleton lineHeight={SMALL_LINE} lines={3} gap={2} />
      </Stack>
    </Card>
  );
}
