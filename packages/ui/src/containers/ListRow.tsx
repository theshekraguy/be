import type { ReactNode } from 'react';
import { View } from 'react-native';
import { layout, type SemanticToken } from '@boro/tokens';
import { Icon, type IconName } from '../primitives/Icon.js';
import { Pressable } from '../primitives/Pressable.js';
import { spaceAt } from '../primitives/Box.js';
import { Text } from '../primitives/Text.js';
import { useTheme } from '../theme/useTheme.js';

export interface ListRowProps {
  readonly label: string;
  readonly icon?: IconName;
  readonly iconColor?: SemanticToken;
  /** A short value at the trailing edge ("৩টা খোলা"). */
  readonly value?: string;
  /** A second line under the label. */
  readonly detail?: string;
  readonly onPress: () => void;
  /** Draws the hairline under the row — every row but the last in a group. */
  readonly divider?: boolean;
  readonly testID?: string;
}

/**
 * One tappable row in a grouped list (`04 §6.10`): icon, label, optional value,
 * chevron. Every row in the app looks the same — no row gets a border its
 * siblings do not have (the founder's phone pass, 2026-11-21).
 */
export function ListRow({
  label,
  icon,
  iconColor = 'brand/text',
  value,
  detail,
  onPress,
  divider = false,
  testID,
}: ListRowProps): ReactNode {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={value !== undefined ? `${label}, ${value}` : label}
      onPress={onPress}
      haptic="buttonPress"
      {...(testID !== undefined ? { testID } : {})}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: spaceAt(4),
        minHeight: layout.minTouchTarget + spaceAt(4),
        paddingVertical: spaceAt(3),
        borderBottomWidth: divider ? 1 : 0,
        borderBottomColor: theme.colors['border/hairline'],
      }}
    >
      {icon !== undefined ? <Icon name={icon} color={iconColor} /> : null}
      <View style={{ flex: 1, gap: spaceAt(1) }}>
        <Text token="body-l">{label}</Text>
        {detail !== undefined ? (
          <Text token="body-s" color="text/secondary">
            {detail}
          </Text>
        ) : null}
      </View>
      {value !== undefined ? (
        <Text token="label-m" color="text/secondary">
          {value}
        </Text>
      ) : null}
      <Icon name="chevronRight" size="sm" color="text/tertiary" />
    </Pressable>
  );
}
