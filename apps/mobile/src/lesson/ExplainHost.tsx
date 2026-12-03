import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { layout, moment, radius } from '@boro/tokens';
import {
  ExplainSheet,
  HStack,
  Icon,
  Pressable,
  Text,
  spaceAt,
  useLocale,
  useTheme,
} from '@boro/ui';
import type { SubmitAnswerResponse } from '@boro/schemas';
import { apiConfig } from '../api/config';
import { getExplanation } from '../api/client';
import { autoOpenKey } from './explain';
import { MASCOTS } from '../mascots/art';

export function explanationQueryKey(id: string): readonly ['learn', 'explanation', string] {
  return ['learn', 'explanation', id] as const;
}

/**
 * Prefetch + open state for the explain sheet after an answer.
 *
 * Auto-open fires once per `autoOpenKey`. Closing returns to the feedback card;
 * "চালিয়ে যাও" still advances. A failed load never blocks.
 */
export function useExplanationSheet(
  graded: SubmitAnswerResponse | undefined,
  attemptIdentity: string | null,
): {
  readonly open: boolean;
  readonly openSheet: () => void;
  readonly closeSheet: () => void;
  readonly explanationId: string | null;
} {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const autoOpenedFor = useRef<string | null>(null);
  const explanationId = graded?.explanationId ?? null;

  useEffect(() => {
    if (explanationId === null) return;
    void queryClient.prefetchQuery({
      queryKey: explanationQueryKey(explanationId),
      queryFn: () => getExplanation(apiConfig(), explanationId),
    });
  }, [explanationId, queryClient]);

  useEffect(() => {
    setOpen(false);
    autoOpenedFor.current = null;
  }, [attemptIdentity]);

  useEffect(() => {
    const key = autoOpenKey(graded, attemptIdentity);
    if (key === null) return;
    if (autoOpenedFor.current === key) return;
    // A beat after the answer, not with it: the wrong sound first, then the sheet.
    // Marked as opened only when it opens, so a re-render inside the beat re-arms it.
    const timer = setTimeout(() => {
      autoOpenedFor.current = key;
      setOpen(true);
    }, moment.explainAutoOpenDelayMs);
    return () => clearTimeout(timer);
  }, [graded, attemptIdentity]);

  return {
    open,
    openSheet: () => setOpen(true),
    closeSheet: () => setOpen(false),
    explanationId,
  };
}

/**
 * The sheet itself: fetches by id when open, shows skeleton / calm error / body.
 */
export function LessonExplainSheet({
  open,
  explanationId,
  onClose,
}: {
  readonly open: boolean;
  readonly explanationId: string | null;
  readonly onClose: () => void;
}): React.ReactElement | null {
  const { locale } = useLocale();
  const enabled = open && explanationId !== null;
  const query = useQuery({
    queryKey: explanationQueryKey(explanationId ?? 'pending'),
    queryFn: () => getExplanation(apiConfig(), explanationId as string),
    enabled,
    retry: 1,
  });

  if (explanationId === null) return null;

  const status =
    query.isError || (query.isFetched && query.data === undefined)
      ? 'error'
      : query.data !== undefined
        ? 'ready'
        : 'loading';

  return (
    <ExplainSheet
      visible={open}
      onClose={onClose}
      locale={locale}
      status={status}
      explanation={query.data ?? null}
      teacher={MASCOTS.boroBhai}
      testID="lesson-explain"
    />
  );
}

/** ℹ️ affordance on the feedback card when the answer carried an explanation id. */
export function ExplainButton({ onPress }: { readonly onPress: () => void }): React.ReactElement {
  const { t } = useLocale();
  const label = t('lesson.explain');
  // One tinted pill with the icon inside it, not an icon floating beside a
  // button: the whole thing is the target, and it reads as one control.
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      haptic="buttonPress"
      onPress={onPress}
      style={{ alignSelf: 'flex-start' }}
      testID="lesson-explain-open"
    >
      <HStack
        gap={2}
        align="center"
        style={{
          minHeight: layout.minTouchTarget,
          paddingHorizontal: spaceAt(4),
          borderRadius: radius.pill,
          backgroundColor: theme.colors['brand/tint'],
        }}
      >
        <Icon name="info" size="sm" color="brand/text" />
        <Text token="label-l" color="brand/text">
          {label}
        </Text>
      </HStack>
    </Pressable>
  );
}
