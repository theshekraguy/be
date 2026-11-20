import type { ReactNode } from 'react';
import { View } from 'react-native';
import { layout, radius } from '@boro/tokens';
import { Icon, type IconName } from '../primitives/Icon.js';
import { Pressable } from '../primitives/Pressable.js';
import { spaceAt } from '../primitives/Box.js';
import { Text } from '../primitives/Text.js';
import { useTheme } from '../theme/useTheme.js';

export interface BannerProps {
  readonly message: string;
  readonly icon?: IconName;
  readonly actionLabel?: string;
  readonly onAction?: () => void;
  readonly testID?: string;
}

/**
 * One calm line under the top bar (`04 §6.11`) — the offline notice is the
 * archetype: one banner for the whole screen, never one card per section.
 * Announced politely; it never steals focus.
 */
export function Banner({ message, icon, actionLabel, onAction, testID }: BannerProps): ReactNode {
  const theme = useTheme();
  return (
    <View
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
      {...(testID !== undefined ? { testID } : {})}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: spaceAt(3),
        marginHorizontal: layout.gutterMobile,
        marginBottom: spaceAt(3),
        paddingLeft: spaceAt(4),
        paddingRight: spaceAt(2),
        minHeight: layout.minTouchTarget + spaceAt(2),
        borderRadius: radius.md,
        backgroundColor: theme.colors['bg/surface-sunken'],
      }}
    >
      {icon !== undefined ? <Icon name={icon} size="sm" color="text/secondary" /> : null}
      <View style={{ flex: 1, paddingVertical: spaceAt(2) }}>
        <Text token="body-s">{message}</Text>
      </View>
      {actionLabel !== undefined && onAction !== undefined ? (
        <Pressable
          accessibilityLabel={actionLabel}
          onPress={onAction}
          haptic="buttonPress"
          testID={testID !== undefined ? `${testID}-action` : undefined}
          style={{
            minHeight: layout.minTouchTarget,
            justifyContent: 'center',
            paddingHorizontal: spaceAt(3),
          }}
        >
          <Text token="label-m" color="brand/text">
            {actionLabel}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}
