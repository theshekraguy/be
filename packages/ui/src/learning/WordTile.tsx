import type { ReactNode } from 'react';
import { View } from 'react-native';
import { layout, opacity, radius } from '@boro/tokens';
import { useLocale } from '../i18n/LocaleProvider.js';
import { spaceAt } from '../primitives/Box.js';
import { Pressable } from '../primitives/Pressable.js';
import { HStack, Stack } from '../primitives/Stack.js';
import { Text } from '../primitives/Text.js';
import { useTheme } from '../theme/useTheme.js';

export interface WordTileData {
  readonly id: string;
  readonly text: string;
}

export interface WordTileProps {
  readonly id: string;
  readonly text: string;
  /** In the answer line, as opposed to still in the bank. */
  readonly placed?: boolean;
  readonly disabled?: boolean;
  readonly onPress?: (id: string) => void;
  readonly testID?: string;
}

export function WordTile({
  id,
  text,
  placed = false,
  disabled = false,
  onPress,
  testID,
}: WordTileProps): ReactNode {
  const theme = useTheme();

  return (
    <Pressable
      accessibilityLabel={text}
      accessibilityState={placed ? { selected: true } : {}}
      disabled={disabled}
      haptic="buttonPress"
      {...(onPress !== undefined && !disabled ? { onPress: () => onPress(id) } : {})}
      {...(testID !== undefined ? { testID } : {})}
      style={{ alignSelf: 'flex-start' }}
    >
      <View
        style={{
          minHeight: layout.minTouchTarget,
          paddingHorizontal: spaceAt(3),
          borderRadius: radius.pill,
          borderWidth: 1,
          borderColor: theme.colors[placed ? 'brand/text' : 'border/strong'],
          backgroundColor: theme.colors[placed ? 'brand/tint' : 'bg/surface'],
          alignItems: 'center',
          justifyContent: 'center',
          opacity: disabled ? opacity.disabled : 1,
        }}
      >
        <Text token="label-l" color={placed ? 'brand/text' : 'text/primary'}>
          {text}
        </Text>
      </View>
    </Pressable>
  );
}

export interface TileTrayProps {
  readonly tiles: readonly WordTileData[];
  /** Ordered ids currently in the answer line. The parent owns this. */
  readonly answer: readonly string[];
  readonly onChange: (ids: readonly string[]) => void;
  readonly disabled?: boolean;
  readonly testID?: string;
}

/**
 * `tap_build`: tap a bank tile to append its id, tap an answer tile to put it
 * back. The tray reports ids, in order, and never decides whether that order
 * is right. A used tile leaves the bank and returns to its original slot, so
 * the bank does not reshuffle under the finger.
 */
export function TileTray({
  tiles,
  answer,
  onChange,
  disabled = false,
  testID,
}: TileTrayProps): ReactNode {
  const theme = useTheme();
  const { t } = useLocale();
  const byId = new Map(tiles.map((tile) => [tile.id, tile]));
  const used = new Set(answer);

  const append = (id: string): void => {
    if (disabled || used.has(id)) return;
    onChange([...answer, id]);
  };

  const remove = (id: string): void => {
    if (disabled) return;
    onChange(answer.filter((placed) => placed !== id));
  };

  return (
    <Stack gap={4} {...(testID !== undefined ? { testID } : {})}>
      <Text token="body-s" color="text/secondary">
        {t('lesson.tapWordsInOrder')}
      </Text>
      <View
        testID="tile-answer"
        style={{
          minHeight: layout.minTouchTarget,
          padding: spaceAt(3),
          borderRadius: radius.md,
          backgroundColor: theme.colors['bg/surface-sunken'],
          flexDirection: 'row',
          flexWrap: 'wrap',
          alignItems: 'center',
          gap: spaceAt(2),
        }}
      >
        {answer.map((id) => {
          const tile = byId.get(id);
          // `24 §5` P53, delegated default: an id the bank does not know still has to be tappable, or
          // the learner could not take it back. The id is the fallback label.
          const text = tile?.text ?? id;
          return (
            <WordTile
              key={id}
              id={id}
              text={text}
              placed
              disabled={disabled}
              onPress={remove}
              testID={`tile-answer-${id}`}
            />
          );
        })}
      </View>
      <HStack gap={2} wrap>
        {tiles.map((tile) =>
          used.has(tile.id) ? null : (
            <WordTile
              key={tile.id}
              id={tile.id}
              text={tile.text}
              disabled={disabled}
              onPress={append}
              testID={`tile-bank-${tile.id}`}
            />
          ),
        )}
      </HStack>
    </Stack>
  );
}
