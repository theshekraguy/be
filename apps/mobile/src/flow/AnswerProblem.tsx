/**
 * A failed answer, in the Flow action dock (`04 §6.11`) — retry here; ✕ is
 * always the way out. Shared by lesson, review, retry and placement.
 */
import { Button, HStack, Stack, Text, useLocale } from '@boro/ui';
import { reviewErrorKey } from '../review/session';

export function AnswerProblem({
  error,
  onRetry,
}: {
  readonly error: unknown;
  readonly onRetry: () => void;
}): React.ReactElement {
  const { t } = useLocale();
  return (
    <HStack gap={3} align="center">
      <Stack grow>
        <Text token="body-m">{t(reviewErrorKey(error))}</Text>
      </Stack>
      <Button variant="secondary" size="md" label={t('error.retryShort')} onPress={onRetry} />
    </HStack>
  );
}
