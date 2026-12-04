import type { ReactNode } from 'react';
import { View } from 'react-native';
import { layout, radius, type SemanticToken } from '@boro/tokens';
import { Icon, type IconName } from '../primitives/Icon.js';
import { Pressable } from '../primitives/Pressable.js';
import { spaceAt } from '../primitives/Box.js';
import { Text } from '../primitives/Text.js';
import { useTheme } from '../theme/useTheme.js';

export interface TopBarProps {
  /** The tab's name, `title-l`. */
  readonly title: string;
  /** At most two status chips or actions (`04 §6.7`). */
  readonly right?: ReactNode;
  readonly testID?: string;
}

/** The top of a tab root (`04 §6.7`): title left, status or actions right. */
export function TopBar({ title, right, testID }: TopBarProps): ReactNode {
  return (
    <View
      {...(testID !== undefined ? { testID } : {})}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: spaceAt(3),
        paddingHorizontal: layout.gutterMobile,
        paddingTop: spaceAt(3),
        paddingBottom: spaceAt(2),
        minHeight: layout.minTouchTarget + spaceAt(5),
      }}
    >
      <View style={{ flex: 1 }}>
        <Text token="title-l" accessibilityRole="header">
          {title}
        </Text>
      </View>
      {right !== undefined ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spaceAt(2) }}>{right}</View>
      ) : null}
    </View>
  );
}

export interface NavBarProps {
  readonly title: string;
  readonly onBack: () => void;
  /** Spoken name of the back button ("ফিরে যাও"). */
  readonly backLabel: string;
  readonly testID?: string;
}

/** The top of a detail screen (`04 §6.7`): a back arrow and the title. */
export function NavBar({ title, onBack, backLabel, testID }: NavBarProps): ReactNode {
  return (
    <View
      {...(testID !== undefined ? { testID } : {})}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: spaceAt(2),
        paddingHorizontal: spaceAt(3),
        paddingVertical: spaceAt(2),
        minHeight: layout.minTouchTarget + spaceAt(4),
      }}
    >
      <Pressable
        accessibilityLabel={backLabel}
        onPress={onBack}
        haptic="buttonPress"
        testID={testID !== undefined ? `${testID}-back` : undefined}
        style={{
          width: layout.minTouchTarget,
          height: layout.minTouchTarget,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Icon name="chevronLeft" />
      </Pressable>
      <View style={{ flex: 1 }}>
        <Text token="title-m" accessibilityRole="header">
          {title}
        </Text>
      </View>
    </View>
  );
}

export interface StatusChipProps {
  readonly icon: IconName;
  /** The number shown, already formatted for the learner's numerals. */
  readonly value: string;
  /** What the number is, spoken and shown in the explainer ("৩ দিনের স্ট্রিক"). */
  readonly accessibilityLabel: string;
  readonly iconColor?: SemanticToken;
  /** Opens the explainer — every status number explains itself (`04 §6.12`). */
  readonly onPress: () => void;
  /**
   * The number is provisional: work done offline has not reached the server yet
   * (`05 §8.3`). A subtle dot follows the number; the caller adds the spoken word to
   * `accessibilityLabel`, since this package holds no copy.
   */
  readonly syncing?: boolean;
  readonly testID?: string;
}

/** A tappable status number in the top bar: icon + value on a sunken pill. */
export function StatusChip({
  icon,
  value,
  accessibilityLabel,
  iconColor = 'text/secondary',
  onPress,
  syncing = false,
  testID,
}: StatusChipProps): ReactNode {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      haptic="buttonPress"
      {...(testID !== undefined ? { testID } : {})}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: spaceAt(1),
        minHeight: layout.minTouchTarget,
        paddingHorizontal: spaceAt(3),
        borderRadius: radius.pill,
        backgroundColor: theme.colors['bg/surface-sunken'],
      }}
    >
      <Icon name={icon} size="sm" color={iconColor} />
      <Text token="label-m">{value}</Text>
      {syncing ? (
        <View
          {...(testID !== undefined ? { testID: `${testID}-syncing` } : {})}
          style={{
            width: spaceAt(2),
            height: spaceAt(2),
            borderRadius: radius.pill,
            backgroundColor: theme.colors['text/secondary'],
          }}
        />
      ) : null}
    </Pressable>
  );
}
