import { useEffect, useState, type ReactNode } from 'react';
import { View } from 'react-native';
import { layout, opacity, radius } from '@boro/tokens';
import type { BnKey } from '@boro/i18n';
import { useLocale } from '../i18n/LocaleProvider.js';
import { spaceAt } from '../primitives/Box.js';
import { Icon } from '../primitives/Icon.js';
import { Pressable } from '../primitives/Pressable.js';
import { HStack, Stack } from '../primitives/Stack.js';
import { Text } from '../primitives/Text.js';
import { useTheme } from '../theme/useTheme.js';

export interface MatchItem {
  readonly id: string;
  readonly text: string;
}

export interface MatchGridProps {
  readonly left: readonly MatchItem[];
  readonly right: readonly MatchItem[];
  /** left id → right id. The parent owns the pairs; the grid only edits them. */
  readonly pairs: Readonly<Record<string, string>>;
  readonly onChange: (pairs: Record<string, string>) => void;
  /**
   * Which left id is armed on first paint, so a story can show the selected
   * state without a gesture. Later taps replace it; the grid is not controlled.
   */
  readonly initialArmedLeftId?: string | null;
  readonly disabled?: boolean;
  readonly testID?: string;
}

type CellState = 'idle' | 'armed' | 'paired';

function MatchCell({
  item,
  state,
  disabled,
  onPress,
  testID,
}: {
  readonly item: MatchItem;
  readonly state: CellState;
  readonly disabled: boolean;
  readonly onPress: (id: string) => void;
  readonly testID: string;
}): ReactNode {
  const theme = useTheme();
  const { t } = useLocale();
  const locked = disabled || state === 'paired';
  const nameKey: BnKey | null =
    state === 'armed' ? 'lesson.selected' : state === 'paired' ? 'lesson.paired' : null;
  const name = nameKey === null ? item.text : `${item.text}, ${t(nameKey)}`;

  return (
    <Pressable
      accessibilityLabel={name}
      accessibilityState={state === 'idle' ? {} : { selected: true }}
      disabled={locked}
      haptic="buttonPress"
      onPress={() => onPress(item.id)}
      testID={testID}
      style={{ alignSelf: 'stretch' }}
    >
      <View
        style={{
          minHeight: layout.minTouchTarget,
          paddingHorizontal: spaceAt(3),
          paddingVertical: spaceAt(2),
          borderRadius: radius.md,
          borderWidth: 1,
          borderColor: theme.colors[state === 'idle' ? 'border/strong' : 'brand/text'],
          backgroundColor: theme.colors[state === 'idle' ? 'bg/surface' : 'brand/tint'],
          opacity: disabled && state !== 'paired' ? opacity.disabled : 1,
        }}
      >
        <HStack gap={2} align="center">
          {state === 'paired' ? <Icon name="check" size="sm" color="brand/text" /> : null}
          <Text token="body-l" color={state === 'idle' ? 'text/primary' : 'brand/text'}>
            {item.text}
          </Text>
        </HStack>
      </View>
    </Pressable>
  );
}

/**
 * `match_pairs`: tap a left item, then a right item. Paired items lock. The
 * grid reports `Record<leftId, rightId>` and does not grade the pair.
 * `24 §5` P53, delegated default: a right tap with nothing armed does nothing (left, then right).
 * Tapping the armed left again clears it. `initialArmedLeftId` is first paint
 * only — later taps replace it, and the grid is not controlled.
 */
export function MatchGrid({
  left,
  right,
  pairs,
  onChange,
  initialArmedLeftId = null,
  disabled = false,
  testID,
}: MatchGridProps): ReactNode {
  const [armed, setArmed] = useState<string | null>(initialArmedLeftId);
  const usedRight = new Set(Object.values(pairs));

  useEffect(() => {
    if (armed === null) return;
    const stillThere = left.some((item) => item.id === armed);
    if (!stillThere || Object.hasOwn(pairs, armed)) setArmed(null);
  }, [armed, left, pairs]);

  const pressLeft = (id: string): void => {
    if (disabled || Object.hasOwn(pairs, id)) return;
    setArmed((current) => (current === id ? null : id));
  };

  const pressRight = (id: string): void => {
    if (disabled || armed === null) return;
    if (Object.hasOwn(pairs, armed) || usedRight.has(id)) return;
    onChange({ ...pairs, [armed]: id });
    setArmed(null);
  };

  return (
    <HStack gap={3} align="flex-start" {...(testID !== undefined ? { testID } : {})}>
      <Stack gap={2} style={{ flex: 1 }}>
        {left.map((item) => (
          <MatchCell
            key={item.id}
            item={item}
            state={Object.hasOwn(pairs, item.id) ? 'paired' : armed === item.id ? 'armed' : 'idle'}
            disabled={disabled}
            onPress={pressLeft}
            testID={`match-left-${item.id}`}
          />
        ))}
      </Stack>
      <Stack gap={2} style={{ flex: 1 }}>
        {right.map((item) => (
          <MatchCell
            key={item.id}
            item={item}
            state={usedRight.has(item.id) ? 'paired' : 'idle'}
            disabled={disabled}
            onPress={pressRight}
            testID={`match-right-${item.id}`}
          />
        ))}
      </Stack>
    </HStack>
  );
}
