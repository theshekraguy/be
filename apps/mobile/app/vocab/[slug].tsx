import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useInfiniteQuery } from '@tanstack/react-query';
import { FlashList } from '@shopify/flash-list';
import { layout, radius, typography } from '@boro/tokens';
import {
  BottomSheet,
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
import type { VocabPackWord } from '@boro/schemas';
import { apiConfig } from '../../src/api/config';
import { getVocabPackWords } from '../../src/api/client';
import { analytics } from '../../src/analytics/analytics';
import { sectionPending } from '../../src/home/state';
import { isNetworkFailure } from '../../src/net/connectivity';
import { reviewErrorKey } from '../../src/review/session';
import {
  STATUS_COLORS,
  WORD_ROW_ESTIMATE,
  packStatusKey,
  packTitle,
  singleParam,
  vocabPackQueryKey,
  wordPages,
} from '../../src/vocab/view';

const TITLE_LINE = typography['title-m'].lineHeightBn ?? typography['title-m'].lineHeight;
const BODY_LINE = typography['body-m'].lineHeightBn ?? typography['body-m'].lineHeight;
const LOAD_MORE_AT = 0.5;

/**
 * One pack's words (`03 LB-3`, AQ29). Tapping a row opens the mnemonic view in a
 * BottomSheet (same pattern as the lesson explanation sheet).
 */
export default function VocabPackWordsScreen(): React.ReactElement {
  const theme = useTheme();
  const copy = useLocale();
  const { t } = copy;
  const router = useRouter();
  const params = useLocalSearchParams<{ slug: string | string[] }>();
  const slug = singleParam(params.slug);

  const query = useInfiniteQuery({
    queryKey: vocabPackQueryKey(slug ?? ''),
    queryFn: ({ pageParam }) => {
      if (slug === null) throw new Error('missing slug');
      return getVocabPackWords(apiConfig(), slug, pageParam);
    },
    enabled: slug !== null,
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    retry: 1,
  });
  const { refetch } = query;

  useFocusEffect(
    useCallback(() => {
      if (slug === null) return;
      void refetch();
    }, [refetch, slug]),
  );

  // Once per opened pack — not on every page load or focus refetch.
  const openedSlug = useRef<string | null>(null);
  const firstPack = query.data?.pages[0]?.pack;
  useEffect(() => {
    if (firstPack === undefined || openedSlug.current === firstPack.slug) return;
    openedSlug.current = firstPack.slug;
    analytics.emit('vocab.pack_opened', { slug: firstPack.slug, packType: firstPack.packType });
  }, [firstPack]);

  const title =
    slug === null
      ? t('vocab.title')
      : query.data?.pages[0]?.pack !== undefined
        ? packTitle(query.data.pages[0].pack, copy.locale, copy)
        : t('vocab.title');

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors['bg/page'] }}>
      <NavBar
        title={title}
        backLabel={t('nav.back')}
        onBack={() => {
          if (router.canGoBack()) router.back();
          else router.replace('/vocab');
        }}
        testID="vocab-words-nav"
      />
      {slug === null ? (
        <Box padding={5}>
          <Text token="body-m">{t('vocab.empty')}</Text>
        </Box>
      ) : sectionPending(query.data, query.isPending, query.isFetching) ? (
        <WordsSkeleton />
      ) : query.data === undefined ? (
        isNetworkFailure(query.error) ? (
          <WordsSkeleton />
        ) : (
          <Box padding={5}>
            <ProblemCard error={query.error} onRetry={() => void refetch()} />
          </Box>
        )
      ) : (
        <WordList
          slug={slug}
          pages={query.data.pages}
          hasNextPage={query.hasNextPage}
          isFetchingNextPage={query.isFetchingNextPage}
          isFetchNextPageError={query.isFetchNextPageError}
          error={query.error}
          fetchNextPage={() => void query.fetchNextPage()}
        />
      )}
    </View>
  );
}

function WordList({
  slug,
  pages,
  hasNextPage,
  isFetchingNextPage,
  isFetchNextPageError,
  error,
  fetchNextPage,
}: {
  readonly slug: string;
  readonly pages: readonly { readonly data: readonly VocabPackWord[] }[];
  readonly hasNextPage: boolean;
  readonly isFetchingNextPage: boolean;
  readonly isFetchNextPageError: boolean;
  readonly error: unknown;
  readonly fetchNextPage: () => void;
}): React.ReactElement {
  const theme = useTheme();
  const [open, setOpen] = useState<VocabPackWord | null>(null);
  const rows = useMemo(() => wordPages(pages), [pages]);

  const onEndReached = useCallback(() => {
    if (!hasNextPage || isFetchingNextPage || isFetchNextPageError) return;
    fetchNextPage();
  }, [hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage]);

  return (
    <>
      <FlashList
        data={rows}
        renderItem={({ item }) => (
          <WordRow
            word={item}
            onOpen={() => {
              setOpen(item);
              analytics.emit('vocab.mnemonic_viewed', { wordId: item.wordId });
            }}
          />
        )}
        keyExtractor={(item) => item.wordId}
        ListHeaderComponent={<StudyButton slug={slug} />}
        ListFooterComponent={
          isFetchingNextPage ? (
            <Box padding={4}>
              <Skeleton width="100%" height={spaceAt(10)} borderRadius="md" />
            </Box>
          ) : isFetchNextPageError && !isNetworkFailure(error) ? (
            // A network failure is the app's one banner (`04 §6.11`).
            <Box padding={4}>
              <ProblemCard error={error} onRetry={fetchNextPage} />
            </Box>
          ) : undefined
        }
        onEndReached={onEndReached}
        onEndReachedThreshold={LOAD_MORE_AT}
        contentContainerStyle={{
          paddingHorizontal: layout.gutterMobile,
          paddingBottom: layout.sectionGap,
        }}
        style={{ flex: 1, backgroundColor: theme.colors['bg/page'] }}
      />
      <MnemonicSheet word={open} onClose={() => setOpen(null)} />
    </>
  );
}

/**
 * P114: deck study starts from the pack it studies. Above the list, so it is there
 * before the first scroll; the deck itself decides whether there is anything to do.
 */
function StudyButton({ slug }: { readonly slug: string }): React.ReactElement {
  const { t } = useLocale();
  const router = useRouter();
  return (
    <View style={{ paddingTop: spaceAt(4), paddingBottom: spaceAt(4) }}>
      <Button
        variant="slab"
        size="lg"
        label={t('vocab.study')}
        onPress={() => router.push(`/vocab-deck/${encodeURIComponent(slug)}`)}
        testID="vocab-study"
      />
    </View>
  );
}

function WordRow({
  word,
  onOpen,
}: {
  readonly word: VocabPackWord;
  readonly onOpen: () => void;
}): React.ReactElement {
  const { t } = useLocale();
  const theme = useTheme();
  const colours = STATUS_COLORS[word.status];
  return (
    <View style={{ paddingBottom: spaceAt(3), minHeight: WORD_ROW_ESTIMATE }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={word.lemma}
        onPress={onOpen}
        haptic="buttonPress"
        testID={`vocab-word-${word.wordId}`}
      >
        <Card>
          <Stack gap={2}>
            <Text token="body-l">{word.lemma}</Text>
            {word.ipaGb !== null ? (
              <Text token="body-s" color="text/secondary">
                {word.ipaGb}
              </Text>
            ) : null}
            {word.glossBn !== null ? <Text token="body-m">{word.glossBn}</Text> : null}
            <View
              style={{
                alignSelf: 'flex-start',
                backgroundColor: theme.colors[colours.fill],
                borderRadius: radius.pill,
                paddingHorizontal: spaceAt(3),
                paddingVertical: spaceAt(1),
              }}
            >
              <Text token="label-s" color={colours.text}>
                {t(packStatusKey(word.status))}
              </Text>
            </View>
          </Stack>
        </Card>
      </Pressable>
    </View>
  );
}

function MnemonicSheet({
  word,
  onClose,
}: {
  readonly word: VocabPackWord | null;
  readonly onClose: () => void;
}): React.ReactElement {
  const { t } = useLocale();
  return (
    <BottomSheet
      visible={word !== null}
      onClose={onClose}
      accessibilityLabel={word?.lemma ?? t('vocab.mnemonic')}
      testID="vocab-mnemonic"
    >
      {word === null ? null : (
        <Stack gap={4}>
          <Text token="title-m">{word.lemma}</Text>
          <Stack gap={2}>
            <Text token="label-m" color="text/secondary">
              {t('vocab.definition')}
            </Text>
            <Text token="body-m">{word.definitionEn}</Text>
          </Stack>
          {word.example !== null ? (
            <Stack gap={2}>
              <Text token="label-m" color="text/secondary">
                {t('vocab.example')}
              </Text>
              <Text token="body-m">{word.example}</Text>
            </Stack>
          ) : null}
          {word.mnemonic !== null ? (
            <Stack gap={2}>
              <Text token="label-m" color="text/secondary">
                {t('vocab.mnemonic')}
              </Text>
              <Text token="body-m">{word.mnemonic.body}</Text>
            </Stack>
          ) : null}
          <Button variant="slab" size="lg" label={t('lesson.explainGotIt')} onPress={onClose} />
        </Stack>
      )}
    </BottomSheet>
  );
}

function WordsSkeleton(): React.ReactElement {
  return (
    <Box padding={5}>
      <Stack gap={3}>
        <TextSkeleton lineHeight={TITLE_LINE} lines={1} />
        <Skeleton width="100%" height={WORD_ROW_ESTIMATE - spaceAt(3)} borderRadius="md" />
        <Skeleton width="100%" height={WORD_ROW_ESTIMATE - spaceAt(3)} borderRadius="md" />
        <Skeleton width="100%" height={BODY_LINE * 3} borderRadius="md" />
      </Stack>
    </Box>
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
