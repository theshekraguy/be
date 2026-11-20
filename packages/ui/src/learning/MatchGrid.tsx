import { useEffect, useState, type ReactNode } from 'react';
import { View } from 'react-native';
import { layout, opacity, radius, type SemanticToken } from '@boro/tokens';
import type { BnKey } from '@boro/i18n';
import { useLocale } from '../i18n/LocaleProvider.js';
import { spaceAt } from '../primitives/Box.js';
import { Icon, type IconName } from '../primitives/Icon.js';
import { Pressable } from '../primitives/Pressable.js';
import { HStack, Stack } from '../primitives/Stack.js';
import { Text } from '../primitives/Text.js';
import { useTheme } from '../theme/useTheme.js';

export interface MatchItem {
  readonly id: string;
  readonly text: string;
}

/** How one pair the learner made compares with the key. Absent means "not graded". */
export type MatchVerdict = 'correct' | 'wrong';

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
  /**
   * Per pair the learner made, after comparing with `expectedPairs` (P71).
   * A correct answer omits this and keeps the paired look.
   */
  readonly verdicts?: Readonly<Record<string, MatchVerdict>>;
  readonly disabled?: boolean;
  readonly testID?: string;
}

type CellState = 'idle' | 'armed' | 'paired' | 'correct' | 'wrong';

interface Skin {
  readonly fill: SemanticToken;
  readonly text: SemanticToken;
  readonly border: SemanticToken;
  readonly icon: IconName | null;
}

/** A new state does not compile until it has a skin, same as `OptionChip`. */
const SKINS: Record<CellState, Skin> = {
  idle: { fill: 'bg/surface', text: 'text/primary', border: 'border/strong', icon: null },
  armed: { fill: 'brand/tint', text: 'brand/text', border: 'brand/text', icon: null },
  paired: { fill: 'brand/tint', text: 'brand/text', border: 'brand/text', icon: 'check' },
  correct: { fill: 'success/tint', text: 'success/text', border: 'success/text', icon: 'check' },
  wrong: { fill: 'danger/tint', text: 'danger/text', border: 'danger/text', icon: 'close' },
};

function announced(state: CellState): {
  readonly accessibilityState: { readonly selected?: boolean; readonly checked?: boolean };
  readonly nameKey: BnKey | null;
} {
  switch (state) {
    case 'armed':
      return { accessibilityState: { selected: true }, nameKey: 'lesson.selected' };
    case 'paired':
      return { accessibilityState: { selected: true }, nameKey: 'lesson.paired' };
    case 'correct':
      return { accessibilityState: { checked: true }, nameKey: 'lesson.correct' };
    case 'wrong':
      return { accessibilityState: { checked: false }, nameKey: 'lesson.wrong' };
    case 'idle':
      return { accessibilityState: {}, nameKey: null };
  }
}

/** A made pair with no verdict keeps today's paired look. */
function verdictOf(verdict: MatchVerdict | undefined): 'paired' | MatchVerdict {
  if (verdict === 'correct' || verdict === 'wrong') return verdict;
  return 'paired';
}

function rightState(
  id: string,
  pairs: Readonly<Record<string, string>>,
  verdicts: Readonly<Record<string, MatchVerdict>> | undefined,
): CellState {
  for (const [left, right] of Object.entries(pairs)) {
    if (right !== id) continue;
    return verdictOf(verdicts?.[left]);
  }
  return 'idle';
}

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
  const skin = SKINS[state];
  const spoken = announced(state);
  const locked = disabled || state === 'paired' || state === 'correct' || state === 'wrong';
  const name = spoken.nameKey === null ? item.text : `${item.text}, ${t(spoken.nameKey)}`;
  // A graded pair stays full strength when the grid locks, same as a paired cell.
  const dim = disabled && state !== 'paired' && state !== 'correct' && state !== 'wrong';

  return (
    <Pressable
      accessibilityLabel={name}
      accessibilityState={spoken.accessibilityState}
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
          borderColor: theme.colors[skin.border],
          backgroundColor: theme.colors[skin.fill],
          opacity: dim ? opacity.disabled : 1,
        }}
      >
        <HStack gap={2} align="center">
          {skin.icon !== null ? <Icon name={skin.icon} size="sm" color={skin.text} /> : null}
          <Text token="body-l" color={skin.text}>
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
 *
 * After a wrong answer the parent passes `verdicts`. Each pair the learner made
 * then wears the success or error skin. A correct answer passes none.
 */
export function MatchGrid({
  left,
  right,
  pairs,
  onChange,
  initialArmedLeftId = null,
  verdicts,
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
            state={
              Object.hasOwn(pairs, item.id)
                ? verdictOf(verdicts?.[item.id])
                : armed === item.id
                  ? 'armed'
                  : 'idle'
            }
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
            state={rightState(item.id, pairs, verdicts)}
            disabled={disabled}
            onPress={pressRight}
            testID={`match-right-${item.id}`}
          />
        ))}
      </Stack>
    </HStack>
  );
}
