import { useCallback, useMemo, useRef, useState } from 'react';
import { ScrollView } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Button, Card, Icon, Stack, Text, TextSkeleton, useTheme } from '@boro/ui';
import { translate as t } from '@boro/i18n';
import type { QueueItem, SubmitAnswerResponse } from '@boro/schemas';
import { createSession, newIdempotencyKey, submitAnswer } from '../../src/api/client';
import type { ApiError } from '../../src/api/client';
import { apiConfig } from '../../src/api/config';

/**
 * T-008's screen: one `mcq_text`, answered against the real API.
 *
 * It is not `ExerciseShell` — that is T-027, with ten exercise types, the combo
 * ramp, hearts and the explain sheet. This exists to close the loop and prove the
 * four layers meet.
 */
export default function LessonScreen(): React.ReactElement {
  const theme = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();

  // One key and one body per screen visit, held across query retries: a retry is
  // the same request, so the server answers with the same session (`05 §4.3`).
  const startKeyRef = useRef<string>(newIdempotencyKey());
  const startBodyRef = useRef({
    lessonId: id,
    mode: 'normal' as const,
    clientStartedAt: new Date().toISOString(),
    tzOffsetMinutes: -new Date().getTimezoneOffset(),
  });

  const session = useQuery({
    queryKey: ['lesson-session', id, startKeyRef.current],
    queryFn: () => createSession(apiConfig(), startBodyRef.current, startKeyRef.current),
    retry: 1,
  });

  const item: QueueItem | undefined = session.data?.items[0];

  // One key per attempt, held across retries: a retry must replay, not re-grade
  // (`05 §4.3`). Minting it inside the mutation would defeat that.
  const keyRef = useRef<string>(newIdempotencyKey());
  const [chosen, setChosen] = useState<string | null>(null);
  const startedAt = useRef<number>(Date.now());

  const answer = useMutation<SubmitAnswerResponse, ApiError, string>({
    mutationFn: (optionId: string) => {
      if (session.data === undefined || item === undefined) throw new Error('no session');
      return submitAnswer(
        apiConfig(),
        session.data.sessionId,
        {
          itemId: item.itemId,
          answer: { kind: 'option', optionId },
          // Wall-clock here is advisory only — `07 §12.6` has the server cap it.
          elapsedMs: Math.max(0, Date.now() - startedAt.current),
          attemptNo: 1,
          usedHint: false,
          usedExplain: false,
          clientTs: new Date().toISOString(),
          tzOffsetMinutes: -new Date().getTimezoneOffset(),
        },
        keyRef.current,
      );
    },
  });

  const onPick = useCallback(
    (optionId: string) => {
      if (answer.isPending || answer.data !== undefined) return;
      setChosen(optionId);
      answer.mutate(optionId);
    },
    [answer],
  );

  const options = useMemo(
    () => (item?.exercise.type === 'mcq_text' ? item.exercise.options : []),
    [item],
  );

  return (
    <ScrollView
      style={{ backgroundColor: theme.colors['bg/page'] }}
      contentContainerStyle={{ padding: 16, gap: 16 }}
    >
      {session.isPending ? (
        // A skeleton shaped like the question, never a spinner on a learning screen.
        <Card>
          <Stack gap={4}>
            <TextSkeleton lineHeight={31} lines={2} />
            <TextSkeleton lineHeight={26} lines={4} gap={3} />
          </Stack>
        </Card>
      ) : session.isError ? (
        <Card>
          <Stack gap={3}>
            <Text token="title-s">{t('error.generic')}</Text>
            <Button label={t('error.retry')} onPress={() => void session.refetch()} />
          </Stack>
        </Card>
      ) : item?.exercise.type === 'mcq_text' ? (
        <>
          <Card>
            <Stack gap={4}>
              {/* I1: the instruction is Bangla. `Text` picks the family per run,
                  so an embedded English word still renders in Inter. */}
              <Text token="title-m">{item.exercise.prompt.bn ?? ''}</Text>
              {/* An `mcq_text` option carries `text`; `textBn`, `audio` and `image`
                  belong to the other mcq types (`02 §5.2`). An option with neither
                  is malformed content, so it is skipped rather than rendered blank. */}
              {options.map((option) =>
                option.text === undefined ? null : (
                  <Button
                    key={option.id}
                    label={option.text}
                    variant={chosen === option.id ? 'primary' : 'secondary'}
                    size="lg"
                    disabled={answer.data !== undefined}
                    onPress={() => onPick(option.id)}
                  />
                ),
              )}
            </Stack>
          </Card>

          {answer.data !== undefined ? (
            <Card level="overlay">
              <Stack gap={3}>
                <Icon
                  name={answer.data.correct ? 'check' : 'close'}
                  size="lg"
                  color={answer.data.correct ? 'success/text' : 'danger/text'}
                />
                <Text token="title-s">
                  {answer.data.correct ? t('lesson.correct') : t('lesson.wrong')}
                </Text>
                {/* `05 §4.4`: once the learner can no longer earn the item, show what
                    was right. `expected` holds option ids; the learner reads the text. */}
                {!answer.data.correct && expectedText(answer.data.expected, options) !== '' ? (
                  <Text token="body-l">
                    {t('lesson.correctAnswer', {
                      answer: expectedText(answer.data.expected, options),
                    })}
                  </Text>
                ) : null}
                <Text token="body-m" color="text/secondary">
                  {`${t('review.nextDue')} · ${new Date(
                    answer.data.srsUpdate?.due ?? Date.now(),
                  ).toLocaleString()}`}
                </Text>
              </Stack>
            </Card>
          ) : null}

          {answer.isError ? (
            <Card>
              <Text token="body-m">{t('error.generic')}</Text>
            </Card>
          ) : null}
        </>
      ) : (
        <Card>
          <Text token="body-m">{t('error.generic')}</Text>
        </Card>
      )}
    </ScrollView>
  );
}

/** The text of the expected option(s), or '' when there is nothing to show. */
function expectedText(
  expected: string | readonly string[] | undefined,
  options: readonly { readonly id: string; readonly text?: string | undefined }[],
): string {
  if (expected === undefined) return '';
  const ids = typeof expected === 'string' ? [expected] : expected;
  return options
    .filter((o) => ids.includes(o.id) && o.text !== undefined)
    .map((o) => o.text)
    .join(' / ');
}
