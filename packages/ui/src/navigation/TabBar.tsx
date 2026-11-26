import { useEffect, type ReactNode } from 'react';
import { View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { layout, radius, spring } from '@boro/tokens';
import { Icon, type IconName } from '../primitives/Icon.js';
import { Pressable } from '../primitives/Pressable.js';
import { spaceAt } from '../primitives/Box.js';
import { Text } from '../primitives/Text.js';
import { useTheme } from '../theme/useTheme.js';

export interface TabBarItem {
  readonly key: string;
  readonly label: string;
  readonly icon: IconName;
  readonly active: boolean;
  readonly onPress: () => void;
  readonly testID?: string;
}

export interface TabBarProps {
  readonly items: readonly TabBarItem[];
  /** The device's bottom safe-area inset; the bar pads itself above it. */
  readonly bottomInset?: number;
  readonly testID?: string;
}

/** The selection pill is wider than the icon so the active tab reads at a glance. */
const PILL_WIDTH = spaceAt(11);
const PILL_HEIGHT = spaceAt(8);
/** The pill grows from this scale when its tab becomes active. */
const PILL_REST_SCALE = 0.6;

/**
 * The app's five-tab bar (`04 §6.6`). Always icon + label — a label is what makes
 * a destination discoverable (§6.12). The active tab sits on a `brand/tint` pill
 * that springs in with `spring.snap`; reduced motion and lite set it instantly.
 */
export function TabBar({ items, bottomInset = 0, testID }: TabBarProps): ReactNode {
  const theme = useTheme();
  return (
    <View
      accessibilityRole="tablist"
      {...(testID !== undefined ? { testID } : {})}
      style={{
        flexDirection: 'row',
        backgroundColor: theme.colors['bg/surface'],
        borderTopWidth: 1,
        borderTopColor: theme.colors['border/hairline'],
        paddingTop: spaceAt(2),
        paddingBottom: spaceAt(2) + bottomInset,
      }}
    >
      {items.map((item) => (
        <TabButton key={item.key} item={item} />
      ))}
    </View>
  );
}

function TabButton({ item }: { readonly item: TabBarItem }): ReactNode {
  const theme = useTheme();
  const still = theme.reduceMotion || theme.lite;
  const on = useSharedValue(item.active ? 1 : 0);

  useEffect(() => {
    const target = item.active ? 1 : 0;
    on.value = still ? target : withSpring(target, spring.snap);
  }, [item.active, still, on]);

  const pillStyle = useAnimatedStyle(() => {
    return {
      opacity: on.value,
      transform: [{ scale: PILL_REST_SCALE + (1 - PILL_REST_SCALE) * on.value }],
    };
  }, [on]);

  const tint = item.active ? 'brand/text' : 'text/secondary';
  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityLabel={item.label}
      accessibilityState={{ selected: item.active }}
      haptic="buttonPress"
      onPress={item.onPress}
      {...(item.testID !== undefined ? { testID: item.testID } : {})}
      style={{
        flex: 1,
        alignItems: 'center',
        justifyContent: 'center',
        minHeight: layout.minTouchTarget,
        gap: spaceAt(1),
      }}
    >
      <View
        style={{
          width: PILL_WIDTH,
          height: PILL_HEIGHT,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Animated.View
          testID={item.testID !== undefined ? `${item.testID}-pill` : undefined}
          style={[
            {
              position: 'absolute',
              width: PILL_WIDTH,
              height: PILL_HEIGHT,
              borderRadius: radius.pill,
              backgroundColor: theme.colors['brand/tint'],
              zIndex: 0,
            },
            pillStyle,
          ]}
        />
        {/*
          Web paints a positioned box over later unpositioned siblings, so the
          absolute pill would hide the icon. A relative wrapper (and zIndex)
          keeps the icon above the pill on web and on Android alike.
        */}
        <View
          testID={item.testID !== undefined ? `${item.testID}-icon` : undefined}
          style={{ position: 'relative', zIndex: 1 }}
        >
          <Icon name={item.icon} size="sm" color={tint} />
        </View>
      </View>
      <Text token="label-s" color={tint}>
        {item.label}
      </Text>
    </Pressable>
  );
}
