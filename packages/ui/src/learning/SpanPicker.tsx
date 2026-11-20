import type { ReactNode } from 'react';
import { View } from 'react-native';
import { layout, opacity, radius } from '@boro/tokens';
import { useLocale } from '../i18n/LocaleProvider.js';
import { spaceAt } from '../primitives/Box.js';
import { Pressable } from '../primitives/Pressable.js';
import { HStack, Stack } from '../primitives/Stack.js';
import { Text } from '../primitives/Text.js';
import { useTheme } from '../theme/useTheme.js';
import { BlankInput } from './BlankInput.js';

/**
 * One word of `sentence`, with half-open offsets into that original string.
 *
 * Tokens split on whitespace. Punctuation stays on its word. The sentence is
 * not trimmed or normalised: a double space is a gap between tokens, and the
 * offsets are UTF-16 code units, which is what the server grades (GQ24).
 */
export interface SentenceToken {
  readonly text: string;
  readonly start: number;
  readonly end: number;
}

/** Inclusive token indexes. `lo === hi` is a single word. */
export interface TokenRange {
  readonly lo: number;
  readonly hi: number;
}

/** Half-open character range `[start, end)` over the original sentence. */
export interface SpanRange {
  readonly start: number;
  readonly end: number;
}

export interface SpanPickerValue {
  readonly span: SpanRange | null;
  readonly text: string;
}

export interface SpanPickerProps {
  /** The sentence the learner finds the mistake in. Offsets refer to this string. */
  readonly sentence: string;
  readonly value: SpanPickerValue;
  readonly onChange: (value: SpanPickerValue) => void;
  readonly disabled?: boolean;
  readonly testID?: string;
}

/**
 * A whitespace character. `trim` is used only to recognise one character, never
 * to rewrite the sentence — offsets have to survive a double space.
 */
function isWhitespace(ch: string): boolean {
  return ch !== '' && ch.trim() === '';
}

/** Words of `sentence`, in order, with offsets into the string as it was given. */
export function sentenceTokens(sentence: string): SentenceToken[] {
  const tokens: SentenceToken[] = [];
  let i = 0;
  while (i < sentence.length) {
    // `charAt` is a UTF-16 code unit. The sentence is English, so that matches
    // the server's offsets. Iterating code points would disagree on a surrogate.
    if (isWhitespace(sentence.charAt(i))) {
      i += 1;
      continue;
    }
    const start = i;
    i += 1;
    while (i < sentence.length && !isWhitespace(sentence.charAt(i))) i += 1;
    tokens.push({ text: sentence.slice(start, i), start, end: i });
  }
  return tokens;
}

/**
 * What a tap does to the selection.
 *
 * The end word is the rightmost selected token.
 *
 * - Nothing selected: the tap selects that one word.
 * - A word outside the range: extend, so the range stays one contiguous run
 *   that includes the tap and every token between it and the old range.
 * - A selected word that is not the end: no change. It is already in the range.
 * - The end word, and it is the only selected word: clear.
 * - The end word of a longer range: shrink by one token from that end.
 *
 * An index outside `0 .. count - 1` changes nothing.
 */
export function applySpanTap(
  selection: TokenRange | null,
  index: number,
  count: number,
): TokenRange | null {
  if (!Number.isInteger(index) || index < 0 || index >= count) return selection;
  if (selection === null) return { lo: index, hi: index };
  const { lo, hi } = selection;
  if (index === hi) {
    if (lo === hi) return null;
    return { lo, hi: hi - 1 };
  }
  if (index >= lo && index < hi) return selection;
  return { lo: Math.min(lo, index), hi: Math.max(hi, index) };
}

/** The character span a token range covers, including the spaces between its words. */
export function spanFromSelection(
  tokens: readonly SentenceToken[],
  selection: TokenRange | null,
): SpanRange | null {
  if (selection === null) return null;
  const first = tokens[selection.lo];
  const last = tokens[selection.hi];
  if (first === undefined || last === undefined) return null;
  if (selection.lo > selection.hi) return null;
  return { start: first.start, end: last.end };
}

/** The token range whose ends are exactly `span`, or null when the span is not on token edges. */
export function selectionFromSpan(
  tokens: readonly SentenceToken[],
  span: SpanRange | null,
): TokenRange | null {
  if (span === null) return null;
  let lo = -1;
  let hi = -1;
  for (let i = 0; i < tokens.length; i += 1) {
    const token = tokens[i];
    if (token === undefined) continue;
    if (token.start === span.start) lo = i;
    if (token.end === span.end) hi = i;
  }
  if (lo === -1 || hi === -1 || lo > hi) return null;
  return { lo, hi };
}

function sameSpan(a: SpanRange | null, b: SpanRange | null): boolean {
  if (a === null || b === null) return a === b;
  return a.start === b.start && a.end === b.end;
}

/**
 * `error_correct`. The learner taps the mistaken word, or a second word to
 * extend the tap into a contiguous range, then types the replacement for that
 * span only. The span is half-open over `sentence`. The text field is
 * `BlankInput` with no chips (P53) — this file does not grow a second text input.
 * It stays on screen, disabled, until a span is chosen, so enabling it does not
 * jump the layout.
 *
 * A chosen word is a filled brand chip (`brand/fill`, `text/on-brand`). The
 * chip's selected tint (`brand/tint`, teal.50) sits on white and read as
 * unselected on a phone. An unchosen word keeps the default chip skin.
 * No motion: a tap only changes which words are marked.
 */
export function SpanPicker({
  sentence,
  value,
  onChange,
  disabled = false,
  testID,
}: SpanPickerProps): ReactNode {
  const theme = useTheme();
  const { t } = useLocale();
  const tokens = sentenceTokens(sentence);
  const selection = selectionFromSpan(tokens, value.span);

  const onToken = (index: number): void => {
    if (disabled) return;
    const next = applySpanTap(selection, index, tokens.length);
    const span = spanFromSelection(tokens, next);
    if (sameSpan(span, value.span)) return;
    onChange({ span, text: value.text });
  };

  const spanChosen = value.span !== null;

  return (
    <Stack gap={4} {...(testID !== undefined ? { testID } : {})}>
      <Text token="body-m" testID="span-hint">
        {t('lesson.spanHint')}
      </Text>
      <HStack
        gap={2}
        wrap
        align="center"
        testID="span-sentence"
        style={{ opacity: disabled ? opacity.disabled : 1 }}
      >
        {tokens.map((token, index) => {
          const selected = selection !== null && index >= selection.lo && index <= selection.hi;
          const name = selected ? `${token.text}, ${t('lesson.selected')}` : token.text;
          return (
            <Pressable
              key={`${token.start}-${token.end}`}
              accessibilityLabel={name}
              accessibilityState={selected ? { selected: true } : {}}
              disabled={disabled}
              haptic="buttonPress"
              onPress={() => onToken(index)}
              testID={`span-token-${index}`}
              style={{ alignSelf: 'flex-start' }}
            >
              <View
                testID={`span-face-${index}`}
                style={{
                  minHeight: layout.minTouchTarget,
                  paddingHorizontal: spaceAt(2),
                  borderRadius: radius.pill,
                  borderWidth: 1,
                  borderColor: theme.colors[selected ? 'brand/fill' : 'border/strong'],
                  backgroundColor: theme.colors[selected ? 'brand/fill' : 'bg/surface'],
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Text token="body-l" color={selected ? 'text/on-brand' : 'text/primary'}>
                  {token.text}
                </Text>
              </View>
            </Pressable>
          );
        })}
      </HStack>
      <BlankInput
        template="___"
        chips={[]}
        fullWidth
        placeholder={t('lesson.spanPlaceholder')}
        value={value.text.length === 0 ? null : { kind: 'text', text: value.text }}
        disabled={disabled || !spanChosen}
        onChange={(next) => {
          if (disabled || !spanChosen) return;
          const text = next !== null && next.kind === 'text' ? next.text : '';
          if (text === value.text) return;
          onChange({ span: value.span, text });
        }}
      />
    </Stack>
  );
}
