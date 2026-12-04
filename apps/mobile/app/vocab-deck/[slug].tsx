import { useCallback } from 'react';
import { ScrollView } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { Box, Button, Card, Stack, Text, useLocale, useTheme } from '@boro/ui';
import { analytics } from '../../src/analytics/analytics';
import { apiConfig } from '../../src/api/config';
import { getVocabDeck } from '../../src/api/client';
import { DeckStudy } from '../../src/vocab/DeckStudy';
import { vocabDeckQueryKey, type DeckTally } from '../../src/vocab/deck';
import { VOCAB_PACKS_QUERY_KEY, singleParam, vocabPackQueryKey } from '../../src/vocab/view';

const PACK_DECK_COPY = {
  empty: 'vocab.deck.empty',
  done: 'vocab.deck.done',
  back: 'vocab.deck.backToPack',
} as const;

/**
 * A vocabulary pack studied as a deck (`03 LB-3`, P114). The session itself is
 * `DeckStudy`, shared with My Words (P123); this route names the pack, its analytics
 * and what to refresh after.
 */
export default function VocabStudyScreen(): React.ReactElement {
  const router = useRouter();
  const queryClient = useQueryClient();
  const params = useLocalSearchParams<{ slug: string | string[] }>();
  const slug = singleParam(params.slug);

  const back = useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.replace(slug === null ? '/vocab' : `/vocab/${slug}`);
  }, [router, slug]);

  const fetchDeck = useCallback(() => {
    if (slug === null) throw new Error('missing slug');
    return getVocabDeck(apiConfig(), slug);
  }, [slug]);

  const onStarted = useCallback(
    (served: { readonly dueCount: number; readonly newCount: number }) => {
      if (slug !== null) analytics.emit('vocab.deck_started', { slug, ...served });
    },
    [slug],
  );

  // The pack's counts and the review badge moved.
  const onCompleted = useCallback(
    (tally: DeckTally) => {
      if (slug === null) return;
      analytics.emit('vocab.deck_completed', {
        slug,
        answered: tally.answered,
        correct: tally.correct,
        newWords: tally.newWords,
      });
      void queryClient.invalidateQueries({ queryKey: VOCAB_PACKS_QUERY_KEY });
      void queryClient.invalidateQueries({ queryKey: vocabPackQueryKey(slug) });
      void queryClient.invalidateQueries({ queryKey: ['review-queue'] });
    },
    [slug, queryClient],
  );

  if (slug === null) return <MissingPack onBack={back} />;

  return (
    <DeckStudy
      queryKey={vocabDeckQueryKey(slug)}
      fetchDeck={fetchDeck}
      copy={PACK_DECK_COPY}
      onBack={back}
      onStarted={onStarted}
      onCompleted={onCompleted}
    />
  );
}

function MissingPack({ onBack }: { readonly onBack: () => void }): React.ReactElement {
  const { t } = useLocale();
  const theme = useTheme();
  return (
    <ScrollView style={{ backgroundColor: theme.colors['bg/page'] }}>
      <Box padding={5}>
        <Card>
          <Stack gap={3}>
            <Text token="title-m">{t('vocab.deck.empty')}</Text>
            <Button label={t('vocab.deck.backToPack')} onPress={onBack} />
          </Stack>
        </Card>
      </Box>
    </ScrollView>
  );
}
