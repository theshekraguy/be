import type { ReactNode } from 'react';
import { View } from 'react-native';
import { layout, radius } from '@boro/tokens';
import type { Locale } from '@boro/i18n';
import { Button } from '../controls/Button.js';
import { useLocale } from '../i18n/LocaleProvider.js';
import { spaceAt } from '../primitives/Box.js';
import { Skeleton, TextSkeleton } from '../primitives/Skeleton.js';
import { HStack, Stack } from '../primitives/Stack.js';
import { Mascot, type MascotArt } from '../illustration/Mascot.js';
import { Text } from '../primitives/Text.js';
import { useTheme } from '../theme/useTheme.js';
import { BottomSheet } from './BottomSheet.js';

/** Mirrors `Explanation` from `@boro/schemas` without a schemas dependency in ui. */
export interface ExplainSheetExplanation {
  readonly id: string;
  readonly skillId: string;
  readonly tier: 1 | 2;
  readonly rule: { readonly bn: string; readonly en: string };
  readonly examples: readonly { readonly bn: string; readonly en: string }[];
  readonly bdErrorWarning: { readonly bn: string; readonly en: string } | null;
}

export type ExplainSheetStatus = 'loading' | 'ready' | 'error';

export interface ExplainSheetProps {
  readonly visible: boolean;
  readonly onClose: () => void;
  /**
   * Learner language for the rule and the warning. Examples always show English
   * with Bangla under it — they teach the target language (`02 §5.3`).
   */
  readonly locale: Locale;
  readonly status: ExplainSheetStatus;
  readonly explanation: ExplainSheetExplanation | null;
  /** Boro Bhai, who teaches in this sheet (`04 §1.2`). Without it, the title stands alone. */
  readonly teacher?: MascotArt | undefined;
  readonly testID?: string;
}

function localised(text: { readonly bn: string; readonly en: string }, locale: Locale): string {
  return locale === 'en' ? text.en : text.bn;
}

/**
 * "বুঝিয়ে দাও" sheet body (`02 §5.3`, T-029b). Presentational: the screen fetches
 * and decides when to open. Loading shows a skeleton of this layout; error shows
 * one calm line and the close button — never a spinner, never a blocked lesson.
 */
export function ExplainSheet({
  visible,
  onClose,
  locale,
  status,
  explanation,
  teacher,
  testID,
}: ExplainSheetProps): ReactNode {
  const { t } = useLocale();
  const title = t('lesson.explain');

  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      accessibilityLabel={title}
      {...(testID !== undefined ? { testID } : {})}
    >
      <Stack gap={5}>
        <HStack gap={3} align="center">
          {teacher !== undefined ? (
            <Mascot art={teacher} size="sm" testID="explain-teacher" />
          ) : null}
          <Text token="title-m" accessibilityRole="header">
            {title}
          </Text>
        </HStack>

        {status === 'loading' ? <ExplainSkeleton /> : null}

        {status === 'error' ? (
          <Stack gap={5}>
            <Text token="body-m" color="text/secondary">
              {t('lesson.explainLoadError')}
            </Text>
            <Button label={t('lesson.explainGotIt')} size="lg" onPress={onClose} />
          </Stack>
        ) : null}

        {status === 'ready' && explanation !== null ? (
          <ExplainBody explanation={explanation} locale={locale} onClose={onClose} />
        ) : null}
      </Stack>
    </BottomSheet>
  );
}

function ExplainBody({
  explanation,
  locale,
  onClose,
}: {
  readonly explanation: ExplainSheetExplanation;
  readonly locale: Locale;
  readonly onClose: () => void;
}): ReactNode {
  const { t } = useLocale();
  const theme = useTheme();

  return (
    <Stack gap={5}>
      {explanation.tier === 2 ? (
        <Text token="label-s" color="brand/text">
          {t('lesson.explainSimpler')}
        </Text>
      ) : null}

      <Text token="body-l">{localised(explanation.rule, locale)}</Text>

      {explanation.examples.map((example, index) => (
        <Stack key={`${explanation.id}-ex-${index}`} gap={1}>
          <Text token="body-l">{example.en}</Text>
          <Text token="body-m" color="text/secondary">
            {example.bn}
          </Text>
        </Stack>
      ))}

      {explanation.bdErrorWarning !== null ? (
        <View
          style={{
            backgroundColor: theme.colors['danger/tint'],
            borderRadius: radius.md,
            padding: layout.cardPadding,
          }}
          testID="explain-bd-warning"
        >
          <Text token="body-m" color="danger/text">
            {localised(explanation.bdErrorWarning, locale)}
          </Text>
        </View>
      ) : null}

      <Button label={t('lesson.explainGotIt')} size="lg" onPress={onClose} />
    </Stack>
  );
}

/** Matches the ready layout: title already painted above; rule + two examples + CTA. */
function ExplainSkeleton(): ReactNode {
  return (
    <Stack gap={5}>
      <TextSkeleton lineHeight={26} lines={2} />
      <Stack gap={1}>
        <TextSkeleton lineHeight={26} lines={1} />
        <TextSkeleton lineHeight={26} lines={1} lastLineWidth="80%" />
      </Stack>
      <Stack gap={1}>
        <TextSkeleton lineHeight={26} lines={1} />
        <TextSkeleton lineHeight={26} lines={1} lastLineWidth="70%" />
      </Stack>
      {/* Near Button `lg` height; space scale, not a free pixel. */}
      <Skeleton width="100%" height={spaceAt(11)} borderRadius="pill" />
    </Stack>
  );
}
