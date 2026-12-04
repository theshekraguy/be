import { useCallback, useState } from 'react';
import { FlatList, TextInput, View, type ListRenderItem } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { layout, radius, textStyle, typography } from '@boro/tokens';
import {
  Box,
  Button,
  Card,
  HStack,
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
import { MY_WORD_LIMITS, type MyWord, type MyWordSource } from '@boro/schemas';
import { analytics } from '../../src/analytics/analytics';
import { apiConfig } from '../../src/api/config';
import {
  captureMyWord,
  getMyWords,
  getMyWordsDeck,
  lookupMyWords,
  newIdempotencyKey,
  removeMyWord,
} from '../../src/api/client';
import { learnerCopy, learnerDate } from '../../src/copy';
import { deckHasWork, deckNextReview } from '../../src/vocab/deck';
import { ANSWER_SCROLL_TAPS } from '../../src/exercise/keyboard';
import { sectionPending, sectionView } from '../../src/home/state';
import { isNetworkFailure } from '../../src/net/connectivity';
import { queueOffline } from '../../src/offline/outboxSync';
import { reviewErrorKey } from '../../src/review/session';
import {
  MY_WORDS_DECK_SUMMARY_KEY,
  MY_WORDS_LIST_KEY,
  canStudy,
  captureNote,
  captureOrQueue,
  capturedEventSource,
  myWordChip,
  myWordRows,
  pickables,
  readCaptureInput,
  type CaptureOutcome,
  type Pickable,
} from '../../src/myWords/state';

const BODY_LINE = typography['body-m'].lineHeightBn ?? typography['body-m'].lineHeight;
const SMALL_LINE = typography['body-s'].lineHeightBn ?? typography['body-s'].lineHeight;
/** How close to the end of the viewport the next page starts loading (a fraction). */
const LOAD_MORE_AT = 0.5;

/**
 * My Words (নিজের শব্দ, `02 §6.6`, `20 RV-4`, T-046) — a detail screen (`04 §6.7`)
 * entered from the Review hub (P124).
 *
 * One field takes a typed word or a pasted sentence. A word is captured as typed; a
 * sentence opens a picker of its words (with our gloss when online), and each tap
 * captures one. A capture with no network is queued for the outbox and lands at the
 * next sync (I2). The list shows every capture newest first: our words with their
 * gloss and progress, the rest as not-yet-ours, and an AI draft with its badge.
 * Removing is online only (P122). Practise opens the My Words deck (P123).
 *
 * The pasted sentence itself is not sent to be kept (P121, AQ39): only the words
 * picked from it.
 */
export default function MyWordsScreen(): React.ReactElement {
  const copy = useLocale();
  const { t } = copy;
  const theme = useTheme();
  const router = useRouter();
  const queryClient = useQueryClient();

  const list = useInfiniteQuery({
    queryKey: MY_WORDS_LIST_KEY,
    queryFn: ({ pageParam }) => getMyWords(apiConfig(), pageParam),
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
  } = list;
  const rows = myWordRows(data?.pages ?? []);
  const view = sectionView({
    hasData: data !== undefined,
    isPending: sectionPending(data, isPending, isFetching),
    isError,
    networkFailure: isNetworkFailure(error),
  });

  const [text, setText] = useState('');
  const [note, setNote] = useState<string | null>(null);
  const [picker, setPicker] = useState<readonly Pickable[] | null>(null);

  const capture = useMutation<CaptureOutcome, unknown, { text: string; source: MyWordSource }>({
    mutationFn: (vars) =>
      captureOrQueue(
        {
          send: (id, body, key) => captureMyWord(apiConfig(), id, body, key),
          queue: (payload) =>
            queueOffline('word.capture', payload, -new Date().getTimezoneOffset()),
          newId: newIdempotencyKey,
          newKey: newIdempotencyKey,
          isNetworkFailure,
        },
        { text: vars.text, source: vars.source, contextSentence: null },
      ),
    onSuccess: (outcome, vars) => {
      const line = captureNote(outcome, vars.text);
      setNote(learnerCopy(copy, line.key, { word: line.word }));
      if (outcome.kind === 'saved') {
        const { myWord } = outcome.response;
        analytics.emit('content.word_captured', {
          source: capturedEventSource(vars.source),
          hadGloss: (myWord.word?.glossBn ?? null) !== null,
        });
        void queryClient.invalidateQueries({ queryKey: MY_WORDS_LIST_KEY });
        void queryClient.invalidateQueries({ queryKey: MY_WORDS_DECK_SUMMARY_KEY });
      }
    },
    onError: (err) => setNote(t(reviewErrorKey(err))),
  });

  const lookup = useMutation({
    mutationFn: (raw: string) => lookupMyWords(apiConfig(), raw),
  });

  const remove = useMutation({
    mutationFn: (id: string) => removeMyWord(apiConfig(), id, newIdempotencyKey()),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: MY_WORDS_LIST_KEY });
      void queryClient.invalidateQueries({ queryKey: MY_WORDS_DECK_SUMMARY_KEY });
    },
    onError: (err) => setNote(t(reviewErrorKey(err))),
  });
  const { mutate: removeWord } = remove;

  // P130: Practise appears only when the deck has something to play now. Until the
  // deck answers (or if it fails) the button stays, so a slow network hides nothing.
  const studyable = canStudy(rows);
  const deckSummary = useQuery({
    queryKey: MY_WORDS_DECK_SUMMARY_KEY,
    queryFn: () => getMyWordsDeck(apiConfig()),
    enabled: studyable,
  });
  const { refetch: refetchDeckSummary } = deckSummary;
  // Back from a deck session the words' schedule has moved.
  useFocusEffect(
    useCallback(() => {
      if (studyable) void refetchDeckSummary();
    }, [studyable, refetchDeckSummary]),
  );
  const showPractise =
    studyable && (deckSummary.data === undefined || deckHasWork(deckSummary.data));
  const next =
    studyable && deckSummary.data !== undefined && !showPractise
      ? deckNextReview(deckSummary.data.nextDueAt, new Date())
      : null;

  const onAdd = useCallback(async () => {
    const input = readCaptureInput(text);
    setNote(null);
    if (input.kind === 'none') {
      setNote(t('myWords.noWord'));
      return;
    }
    if (input.kind === 'word') {
      capture.mutate({ text: input.text, source: 'typed' });
      setText('');
      setPicker(null);
      return;
    }
    // A sentence: the lookup marks what is known; offline, every word is offered.
    let found = null;
    try {
      found = (await lookup.mutateAsync(text)).data;
    } catch {
      found = null;
    }
    const offered = pickables(input, found);
    setPicker(offered);
    if (offered.length === 0) setNote(t('myWords.pickAllKnown'));
    setText('');
  }, [text, t, capture, lookup]);

  const onPick = useCallback(
    (picked: Pickable) => {
      capture.mutate({ text: picked.text, source: 'paste' });
      setPicker((current) => current?.filter((p) => p.text !== picked.text) ?? null);
    },
    [capture],
  );

  const onEndReached = useCallback(() => {
    if (!hasNextPage || isFetchingNextPage || isFetchNextPageError) return;
    void fetchNextPage();
  }, [hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage]);

  const renderItem = useCallback<ListRenderItem<MyWord>>(
    ({ item }) => <MyWordRow word={item} onRemove={removeWord} />,
    [removeWord],
  );

  const header = (
    <Stack gap={5} style={{ paddingBottom: spaceAt(5) }}>
      <AddCard
        text={text}
        onChangeText={setText}
        onAdd={() => void onAdd()}
        busy={capture.isPending || lookup.isPending}
        note={note}
      />
      {picker !== null && picker.length > 0 ? (
        <PickerCard picks={picker} onPick={onPick} onDone={() => setPicker(null)} />
      ) : null}
      {showPractise ? (
        <Button
          variant="slab"
          size="lg"
          label={t('myWords.study')}
          onPress={() => router.push('/my-words/deck')}
          testID="my-words-study"
        />
      ) : next !== null ? (
        <Stack gap={1} testID="my-words-scheduled">
          <Text token="body-l">{t('vocab.deck.scheduled')}</Text>
          <Text token="body-m" color="text/secondary">
            {next.kind === 'today'
              ? t('vocab.deck.nextReviewToday')
              : t('vocab.deck.nextReviewOn', { date: learnerDate(copy, next.day) })}
          </Text>
        </Stack>
      ) : null}
    </Stack>
  );

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors['bg/page'] }}>
      <NavBar
        title={t('myWords.title')}
        onBack={() => router.back()}
        backLabel={t('nav.back')}
        testID="my-words-nav"
      />
      {view === 'skeleton' ? (
        <Box padding={5}>
          <ListSkeleton />
        </Box>
      ) : view === 'error' ? (
        <Box padding={5}>
          <ProblemCard error={error} onRetry={() => void refetch()} />
        </Box>
      ) : (
        <FlatList
          style={{ flex: 1 }}
          contentContainerStyle={{ padding: spaceAt(5) }}
          keyboardShouldPersistTaps={ANSWER_SCROLL_TAPS}
          data={rows}
          keyExtractor={rowKey}
          renderItem={renderItem}
          ListHeaderComponent={header}
          ItemSeparatorComponent={RowSeparator}
          ListEmptyComponent={EmptyList}
          ListFooterComponent={
            isFetchingNextPage ? (
              <FooterSkeleton />
            ) : isFetchNextPageError && !isNetworkFailure(error) ? (
              <Box style={{ marginTop: spaceAt(3) }}>
                <ProblemCard error={error} onRetry={() => void fetchNextPage()} />
              </Box>
            ) : undefined
          }
          onEndReached={onEndReached}
          onEndReachedThreshold={LOAD_MORE_AT}
        />
      )}
    </View>
  );
}

function rowKey(row: MyWord): string {
  return row.id;
}

function AddCard({
  text,
  onChangeText,
  onAdd,
  busy,
  note,
}: {
  readonly text: string;
  readonly onChangeText: (next: string) => void;
  readonly onAdd: () => void;
  readonly busy: boolean;
  readonly note: string | null;
}): React.ReactElement {
  const { t } = useLocale();
  const theme = useTheme();
  // Bangla line height for the field: the hint is Bangla, and a Latin line height
  // clips conjuncts (CLAUDE.md §8).
  const face = textStyle('body-m', 'bangla');
  return (
    <Card>
      <Stack gap={3}>
        <Text token="label-m">{t('myWords.inputLabel')}</Text>
        <Box
          background="bg/surface-sunken"
          borderColor="border/strong"
          borderRadius="md"
          paddingX={3}
          style={{ minHeight: layout.minTouchTarget, justifyContent: 'center' }}
        >
          <TextInput
            value={text}
            onChangeText={onChangeText}
            placeholder={t('myWords.placeholder')}
            placeholderTextColor={theme.colors['text/tertiary']}
            accessibilityLabel={t('myWords.inputLabel')}
            autoCorrect={false}
            autoCapitalize="none"
            multiline
            maxLength={MY_WORD_LIMITS.lookupChars}
            allowFontScaling={false}
            underlineColorAndroid="transparent"
            testID="my-words-input"
            style={{
              fontFamily: face.fontFamily,
              fontSize: face.fontSize * theme.fontScale,
              lineHeight: face.lineHeight * theme.fontScale,
              color: theme.colors['text/primary'],
              paddingVertical: spaceAt(2),
            }}
          />
        </Box>
        <Button
          label={t('myWords.add')}
          onPress={onAdd}
          disabled={text.trim().length === 0}
          loading={busy}
          testID="my-words-add"
        />
        {note !== null ? (
          <Text token="body-s" color="text/secondary" testID="my-words-note">
            {note}
          </Text>
        ) : null}
      </Stack>
    </Card>
  );
}

function PickerCard({
  picks,
  onPick,
  onDone,
}: {
  readonly picks: readonly Pickable[];
  readonly onPick: (pick: Pickable) => void;
  readonly onDone: () => void;
}): React.ReactElement {
  const { t } = useLocale();
  const theme = useTheme();
  return (
    <Card>
      <Stack gap={4}>
        <Text token="title-s">{t('myWords.pickTitle')}</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spaceAt(2) }}>
          {picks.map((pick) => (
            <Pressable
              key={pick.text}
              accessibilityRole="button"
              accessibilityLabel={pick.text}
              onPress={() => onPick(pick)}
              haptic="buttonPress"
              testID={`my-words-pick-${pick.text}`}
              style={{
                minHeight: layout.minTouchTarget,
                justifyContent: 'center',
                paddingHorizontal: spaceAt(3),
                borderRadius: radius.pill,
                backgroundColor: theme.colors['brand/tint'],
              }}
            >
              <Text token="label-m" color="brand/text">
                {pick.gloss === null ? pick.text : `${pick.text} · ${pick.gloss}`}
              </Text>
            </Pressable>
          ))}
        </View>
        <Button variant="secondary" label={t('myWords.pickDone')} onPress={onDone} />
      </Stack>
    </Card>
  );
}

function MyWordRow({
  word,
  onRemove,
}: {
  readonly word: MyWord;
  readonly onRemove: (id: string) => void;
}): React.ReactElement {
  const copy = useLocale();
  const { t } = copy;
  const theme = useTheme();
  const chip = myWordChip(word);
  const title = word.word?.lemma ?? word.text;
  const ipa = word.word?.ipaGb ?? null;
  const gloss = word.word?.glossBn ?? null;
  return (
    <Card>
      <Stack gap={2}>
        <HStack gap={3} align="center">
          <View style={{ flex: 1 }}>
            <Text token="body-l">{title}</Text>
          </View>
          <Button
            variant="plain"
            size="sm"
            label={t('myWords.remove')}
            accessibilityLabel={learnerCopy(copy, 'myWords.removeLabel', { word: title })}
            // TODO(spec): no confirmation — re-adding is one tap and the card stays (P122).
            onPress={() => onRemove(word.id)}
            testID={`my-words-remove-${word.id}`}
          />
        </HStack>
        {ipa !== null ? (
          <Text token="body-s" color="text/secondary">
            {ipa}
          </Text>
        ) : null}
        {gloss !== null ? <Text token="body-m">{gloss}</Text> : null}
        <View
          style={{
            alignSelf: 'flex-start',
            backgroundColor: theme.colors[chip.colours.fill],
            borderRadius: radius.pill,
            paddingHorizontal: spaceAt(3),
            paddingVertical: spaceAt(1),
          }}
        >
          <Text token="label-s" color={chip.colours.text}>
            {t(chip.key)}
          </Text>
        </View>
      </Stack>
    </Card>
  );
}

function EmptyList(): React.ReactElement {
  const { t } = useLocale();
  return (
    <Card>
      <Text token="body-m">{t('myWords.empty')}</Text>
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

function FooterSkeleton(): React.ReactElement {
  return (
    <Box style={{ marginTop: spaceAt(3) }}>
      <RowSkeleton />
    </Box>
  );
}

function ListSkeleton(): React.ReactElement {
  return (
    <Stack gap={5}>
      <Skeleton width="100%" height={spaceAt(12)} borderRadius="lg" />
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
        <TextSkeleton lineHeight={SMALL_LINE} lines={1} gap={2} />
      </Stack>
    </Card>
  );
}
