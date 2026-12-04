import { useCallback } from 'react';
import { useRouter } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { analytics } from '../../src/analytics/analytics';
import { apiConfig } from '../../src/api/config';
import { getMyWordsDeck } from '../../src/api/client';
import { MY_WORDS_DECK_KEY, MY_WORDS_LIST_KEY } from '../../src/myWords/state';
import { DeckStudy } from '../../src/vocab/DeckStudy';
import type { DeckTally } from '../../src/vocab/deck';

const MY_WORDS_DECK_COPY = {
  empty: 'myWords.deck.empty',
  done: 'myWords.deck.done',
  back: 'myWords.deck.back',
} as const;

/**
 * My Words studied as a deck (P123): due cards on captured words, then captured
 * words not yet started — the pack deck's session (`DeckStudy`, P114), over the
 * learner's own words. Every answer goes to the one SRS store (I3).
 */
export default function MyWordsDeckScreen(): React.ReactElement {
  const router = useRouter();
  const queryClient = useQueryClient();

  const back = useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.replace('/my-words');
  }, [router]);

  const fetchDeck = useCallback(() => getMyWordsDeck(apiConfig()), []);

  const onStarted = useCallback(
    (served: { readonly dueCount: number; readonly newCount: number }) => {
      analytics.emit('vocab.my_words_deck_started', served);
    },
    [],
  );

  // The words' progress chips and the review badge moved.
  const onCompleted = useCallback(
    (tally: DeckTally) => {
      analytics.emit('vocab.my_words_deck_completed', {
        answered: tally.answered,
        correct: tally.correct,
        newWords: tally.newWords,
      });
      void queryClient.invalidateQueries({ queryKey: MY_WORDS_LIST_KEY });
      void queryClient.invalidateQueries({ queryKey: ['review-queue'] });
    },
    [queryClient],
  );

  return (
    <DeckStudy
      queryKey={MY_WORDS_DECK_KEY}
      fetchDeck={fetchDeck}
      copy={MY_WORDS_DECK_COPY}
      onBack={back}
      onStarted={onStarted}
      onCompleted={onCompleted}
    />
  );
}
