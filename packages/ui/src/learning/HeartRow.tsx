import type { ReactNode } from 'react';
import { View } from 'react-native';
import { formatNumber } from '@boro/i18n';
import { useLocale } from '../i18n/LocaleProvider.js';
import { Icon } from '../primitives/Icon.js';
import { HStack } from '../primitives/Stack.js';
import { Text } from '../primitives/Text.js';

/**
 * How many hearts to draw. The engine's max lives in `learning-engine` and this
 * package does not import it (no new dependency). The parent passes the count it
 * was given. A negative or non-finite count is not a state `02 §5.4` describes,
 * so it draws as empty rather than as a nonsense row of icons.
 *
 * `24 §5` P53, delegated default: this row does not cap at the engine's max of 5, and unlimited
 * hearts use the same danger colour as a counted heart. No Super colour is named.
 */
function heartCount(hearts: number): number {
  if (!Number.isFinite(hearts)) return 0;
  const whole = Math.trunc(hearts);
  return whole < 0 ? 0 : whole;
}

export interface HeartRowProps {
  /**
   * `null` — hearts are off for this surface (`02 §5.4`: labs, exams, the first
   * three days). The row renders nothing, so a disabled surface is not an empty
   * meter.
   * `'unlimited'` — Super. A number would be a lie.
   * A number — how many are left.
   */
  readonly hearts: number | 'unlimited' | null;
  /**
   * One heart and the count ("♥ 5") — the lesson flow bar's form (`04 §6.9`),
   * where five icons would crowd the progress bar.
   */
  readonly compact?: boolean;
  readonly testID?: string;
}

export function HeartRow({ hearts, compact = false, testID }: HeartRowProps): ReactNode {
  const { t, locale, banglaNumerals } = useLocale();
  if (hearts === null) return null;

  const id = testID !== undefined ? { testID } : {};

  if (hearts === 'unlimited') {
    return (
      <HStack gap={2} align="center" {...id}>
        <Icon name="heart" size="sm" color="danger/fill" />
        <Text token="label-m" color="text/primary">
          {t('hearts.unlimited')}
        </Text>
      </HStack>
    );
  }

  const count = heartCount(hearts);
  if (count === 0) {
    return (
      <HStack gap={2} align="center" {...id}>
        <Icon name="heart" size="sm" color="danger/text" />
        <Text token="label-m" color="danger/text">
          {t('hearts.empty')}
        </Text>
      </HStack>
    );
  }

  if (compact) {
    return (
      <View accessibilityLabel={t('a11y.heartsRemaining', { count })} {...id}>
        <HStack gap={1} align="center">
          <Icon name="heart" size="sm" color="danger/fill" />
          <Text token="label-m" color="danger/text">
            {formatNumber(count, { locale, banglaNumerals })}
          </Text>
        </HStack>
      </View>
    );
  }

  // The icons are decorative (Icon hides them). The count has to live on the
  // row or a screen reader would hear nothing — five hearts and no words.
  return (
    <View accessibilityLabel={t('a11y.heartsRemaining', { count })} {...id}>
      <HStack gap={1} align="center">
        {Array.from({ length: count }, (_, index) => (
          <Icon key={index} name="heart" size="sm" color="danger/fill" />
        ))}
      </HStack>
    </View>
  );
}
