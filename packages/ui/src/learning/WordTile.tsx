import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { View, type LayoutChangeEvent } from 'react-native';
import Animated, {
  LinearTransition,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { layout, opacity, radius, spring } from '@boro/tokens';
import { useLocale } from '../i18n/LocaleProvider.js';
import { spaceAt } from '../primitives/Box.js';
import { Pressable } from '../primitives/Pressable.js';
import { Stack } from '../primitives/Stack.js';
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

/** A tile's look, without the press: shared by the tile and the answer line's sizer. */
function TileFace({
  text,
  placed,
  disabled,
}: {
  readonly text: string;
  readonly placed: boolean;
  readonly disabled: boolean;
}): ReactNode {
  const theme = useTheme();
  return (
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
  );
}

export function WordTile({
  id,
  text,
  placed = false,
  disabled = false,
  onPress,
  testID,
}: WordTileProps): ReactNode {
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
      <TileFace text={text} placed={placed} disabled={disabled} />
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

/** A position inside the tray, in layout points. */
export interface TrayPoint {
  readonly x: number;
  readonly y: number;
}

/** Where a tile drawn at `to` must start so that it appears at `from`. */
export function flightOffset(from: TrayPoint, to: TrayPoint): TrayPoint {
  return { x: from.x - to.x, y: from.y - to.y };
}

const ORIGIN: TrayPoint = { x: 0, y: 0 };

function plus(a: TrayPoint, b: TrayPoint): TrayPoint {
  return { x: a.x + b.x, y: a.y + b.y };
}

function pointOf(event: LayoutChangeEvent): TrayPoint {
  const { x, y } = event.nativeEvent.layout;
  return { x, y };
}

/**
 * A tile that can fly: it is drawn where the layout puts it, translated so it
 * starts where it was, then springs home (`spring.snap`, a tap response). The
 * tray works in its own coordinates, from `onLayout`, so a scrolled screen
 * cannot skew a flight. Transform and opacity only (`04 §5.1`).
 */
function useFlight(visible: boolean) {
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  const shown = useSharedValue(visible ? 1 : 0);
  const style = useAnimatedStyle(
    () => ({
      opacity: shown.value,
      transform: [{ translateX: x.value }, { translateY: y.value }],
    }),
    [x, y, shown],
  );
  return {
    style,
    show(from: TrayPoint | null, to: TrayPoint | null): void {
      if (from !== null && to !== null) {
        const offset = flightOffset(from, to);
        x.value = offset.x;
        y.value = offset.y;
        x.value = withSpring(0, spring.snap);
        y.value = withSpring(0, spring.snap);
      }
      shown.value = 1;
    },
    hide(): void {
      shown.value = 0;
    },
  };
}

/** The answer line shifts its tiles with the same spring when one is taken back. */
const SHIFT = LinearTransition.springify()
  .damping(spring.snap.damping)
  .stiffness(spring.snap.stiffness)
  .mass(spring.snap.mass);

interface AnswerSlotProps {
  readonly id: string;
  readonly text: string;
  readonly disabled: boolean;
  /** Where the tile was in the bank, once, when it was just tapped. Null: appear in place. */
  readonly takeOrigin: (id: string) => TrayPoint | null;
  readonly answerBox: () => TrayPoint | null;
  readonly onPlaced: (id: string, at: TrayPoint) => void;
  readonly still: boolean;
  readonly onPress: (id: string) => void;
}

function AnswerSlot({
  id,
  text,
  disabled,
  takeOrigin,
  answerBox,
  onPlaced,
  still,
  onPress,
}: AnswerSlotProps): ReactNode {
  // Read once, at mount: a tile that arrives from the bank waits, unseen, for
  // its first layout so it is never drawn at the destination before it flies.
  const [origin] = useState(() => (still ? null : takeOrigin(id)));
  const flight = useFlight(origin === null);
  const flown = useRef(origin === null);
  return (
    <Animated.View
      {...(still ? {} : { layout: SHIFT })}
      onLayout={(event) => {
        const box = answerBox();
        const at = box === null ? null : plus(box, pointOf(event));
        if (at !== null) onPlaced(id, at);
        if (flown.current) return;
        flown.current = true;
        flight.show(origin, at);
      }}
    >
      <Animated.View style={flight.style}>
        <WordTile
          id={id}
          text={text}
          placed
          disabled={disabled}
          onPress={onPress}
          testID={`tile-answer-${id}`}
        />
      </Animated.View>
    </Animated.View>
  );
}

interface BankSlotProps {
  readonly tile: WordTileData;
  readonly used: boolean;
  readonly disabled: boolean;
  /** Where the tile sat in the answer line, once, when it was just taken back. */
  readonly takeReturn: (id: string) => TrayPoint | null;
  readonly bankBox: () => TrayPoint | null;
  readonly onSlot: (id: string, local: TrayPoint) => void;
  readonly still: boolean;
  readonly onPress: (id: string) => void;
}

function BankSlot({
  tile,
  used,
  disabled,
  takeReturn,
  bankBox,
  onSlot,
  still,
  onPress,
}: BankSlotProps): ReactNode {
  const theme = useTheme();
  const flight = useFlight(!used);
  const local = useRef<TrayPoint | null>(null);
  const was = useRef(used);
  // Before paint: a tapped tile leaves its slot in the frame its copy appears
  // in the answer line, and a returning one starts from where it was.
  useLayoutEffect(() => {
    if (was.current === used) return;
    was.current = used;
    if (used) {
      flight.hide();
      return;
    }
    const from = still ? null : takeReturn(tile.id);
    const box = bankBox();
    flight.show(from, box === null || local.current === null ? null : plus(box, local.current));
  }, [used, still, tile.id, takeReturn, bankBox, flight]);

  return (
    <View
      testID={`tile-slot-${tile.id}`}
      onLayout={(event) => {
        local.current = pointOf(event);
        onSlot(tile.id, local.current);
      }}
    >
      {/* The slot keeps its place while the word is in the answer line, so the
          bank never reflows under the finger. */}
      <View
        aria-hidden
        style={{
          position: 'absolute',
          top: 0,
          right: 0,
          bottom: 0,
          left: 0,
          borderRadius: radius.pill,
          backgroundColor: theme.colors['bg/surface-sunken'],
        }}
      />
      <Animated.View style={flight.style} aria-hidden={used} pointerEvents={used ? 'none' : 'auto'}>
        <WordTile
          id={tile.id}
          text={tile.text}
          disabled={disabled}
          onPress={onPress}
          {...(used ? {} : { testID: `tile-bank-${tile.id}` })}
        />
      </Animated.View>
    </View>
  );
}

/**
 * `tap_build`: tap a bank tile to append its id, tap an answer tile to put it
 * back. The tray reports ids, in order, and never decides whether that order
 * is right. A used tile leaves an empty slot in the bank and returns to it, so
 * the bank does not reshuffle under the finger. The word flies between the two
 * (`24 §5` P112); reduced motion and lite move it at once.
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
  const still = theme.reduceMotion || theme.lite;
  const byId = new Map(tiles.map((tile) => [tile.id, tile]));
  const used = new Set(answer);

  // Positions, all in tray coordinates. Refs: they feed animations, not renders.
  const geometry = useRef({
    answerBox: null as TrayPoint | null,
    bankBox: null as TrayPoint | null,
    slots: new Map<string, TrayPoint>(),
    placed: new Map<string, TrayPoint>(),
    origins: new Map<string, TrayPoint>(),
    returns: new Map<string, TrayPoint>(),
  }).current;
  // The side a word is flying to draws on top, so neither background hides it.
  const [lift, setLift] = useState<'answer' | 'bank'>('answer');
  // The height every word needs once placed, measured by an unseen copy of them
  // all, so the line is that tall from the start and never grows a row mid-answer
  // (P112). A different order can pack into one row more in a rare case; then the
  // line grows as before.
  const [reserve, setReserve] = useState(0);

  const [helpers] = useState(() => ({
    takeOrigin: (id: string): TrayPoint | null => {
      const at = geometry.origins.get(id) ?? null;
      geometry.origins.delete(id);
      return at;
    },
    takeReturn: (id: string): TrayPoint | null => {
      const at = geometry.returns.get(id) ?? null;
      geometry.returns.delete(id);
      return at;
    },
    answerBox: (): TrayPoint | null => geometry.answerBox,
    bankBox: (): TrayPoint | null => geometry.bankBox,
    onPlaced: (id: string, at: TrayPoint): void => {
      geometry.placed.set(id, at);
    },
    onSlot: (id: string, local: TrayPoint): void => {
      geometry.slots.set(id, local);
    },
  }));

  const append = (id: string): void => {
    if (disabled || used.has(id)) return;
    const slot = geometry.slots.get(id);
    if (slot !== undefined) geometry.origins.set(id, plus(geometry.bankBox ?? ORIGIN, slot));
    setLift('answer');
    onChange([...answer, id]);
  };

  const remove = (id: string): void => {
    if (disabled) return;
    const at = geometry.placed.get(id);
    if (at !== undefined) geometry.returns.set(id, at);
    geometry.placed.delete(id);
    setLift('bank');
    onChange(answer.filter((placed) => placed !== id));
  };

  return (
    <Stack gap={4} {...(testID !== undefined ? { testID } : {})}>
      <Text token="body-s" color="text/secondary">
        {t('lesson.tapWordsInOrder')}
      </Text>
      <View
        testID="tile-answer"
        onLayout={(event) => {
          geometry.answerBox = pointOf(event);
        }}
        style={{
          zIndex: lift === 'answer' ? 1 : 0,
          minHeight: Math.max(layout.minTouchTarget, reserve),
          padding: spaceAt(3),
          borderRadius: radius.md,
          backgroundColor: theme.colors['bg/surface-sunken'],
          flexDirection: 'row',
          flexWrap: 'wrap',
          alignItems: 'center',
          gap: spaceAt(2),
        }}
      >
        <View
          aria-hidden
          pointerEvents="none"
          testID="tile-answer-sizer"
          onLayout={(event) => setReserve(event.nativeEvent.layout.height)}
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            opacity: 0,
            padding: spaceAt(3),
            flexDirection: 'row',
            flexWrap: 'wrap',
            gap: spaceAt(2),
          }}
        >
          {tiles.map((tile) => (
            <TileFace key={tile.id} text={tile.text} placed disabled={false} />
          ))}
        </View>
        {answer.map((id) => (
          <AnswerSlot
            key={id}
            id={id}
            // `24 §5` P53, delegated default: an id the bank does not know still has to be tappable, or
            // the learner could not take it back. The id is the fallback label.
            text={byId.get(id)?.text ?? id}
            disabled={disabled}
            takeOrigin={helpers.takeOrigin}
            answerBox={helpers.answerBox}
            onPlaced={helpers.onPlaced}
            still={still}
            onPress={remove}
          />
        ))}
      </View>
      <View
        onLayout={(event) => {
          geometry.bankBox = pointOf(event);
        }}
        style={{
          zIndex: lift === 'bank' ? 1 : 0,
          flexDirection: 'row',
          flexWrap: 'wrap',
          gap: spaceAt(2),
        }}
      >
        {tiles.map((tile) => (
          <BankSlot
            key={tile.id}
            tile={tile}
            used={used.has(tile.id)}
            disabled={disabled}
            takeReturn={helpers.takeReturn}
            bankBox={helpers.bankBox}
            onSlot={helpers.onSlot}
            still={still}
            onPress={append}
          />
        ))}
      </View>
    </Stack>
  );
}
