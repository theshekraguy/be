import { useState, type ReactNode } from 'react';
import { Text as NativeText, TextInput, View } from 'react-native';
import { layout, opacity, textStyle } from '@boro/tokens';
import { useLocale } from '../i18n/LocaleProvider.js';
import { spaceAt } from '../primitives/Box.js';
import { Stack } from '../primitives/Stack.js';
import { Text } from '../primitives/Text.js';
import { hasBangla } from '../text/script.js';
import { useTheme } from '../theme/useTheme.js';
import { OptionChip } from './OptionChip.js';

/**
 * What a `fill_blank` reports upward. Typed answers are the text. A chip answer
 * is the chip id — the server resolves ids (`packages/schemas`), so this
 * component never treats an id as the answer string. `kind` is what keeps a
 * typed string from being mistaken for an id. `null` means the gap is empty.
 *
 * `24 §5` P53, delegated default: the brief says a chip reports its id. The wrapper is so a typed
 * string cannot be read as an id. Confirm T-027b wants this shape.
 */
export type BlankAnswer =
  { readonly kind: 'text'; readonly text: string } | { readonly kind: 'chip'; readonly id: string };

export interface BlankChip {
  readonly id: string;
  readonly text: string;
}

export interface BlankInputProps {
  /** A sentence with one `___`. The first marker is the gap. */
  readonly template: string;
  /** Present when the gap is tapped rather than typed. */
  readonly chips?: readonly BlankChip[];
  readonly value: BlankAnswer | null;
  readonly onChange: (value: BlankAnswer | null) => void;
  readonly disabled?: boolean;
  /**
   * A typed answer is a field, not a gap in a sentence. The input is full width
   * from the first frame, so a keystroke does not re-wrap the row. Ignored when
   * chips are shown: `fill_blank` and `word_form` keep the inline gap.
   */
  readonly fullWidth?: boolean;
  /** Replaces `lesson.typeHere` on the text field. The chip gap does not use it. */
  readonly placeholder?: string;
  /**
   * Characters in the expected answer (the exercise's `gapLength`, P112). A typed
   * inline gap is drawn that wide, so the sentence keeps its shape as the learner
   * types; a longer entry scrolls inside the gap. Without it the gap is
   * `layout.typedGapWidth`.
   */
  readonly gapLength?: number;
  readonly testID?: string;
}

const GAP = '___';

function splitTemplate(template: string): { readonly before: string; readonly after: string } {
  const at = template.indexOf(GAP);
  if (at === -1) {
    // `24 §5` P53, delegated default: the schema rejects a template with no gap. If one arrives
    // anyway, the sentence stays and the gap sits at the end.
    return { before: template, after: '' };
  }
  // `24 §5` P53, delegated default: only the first `___` is the gap. A later marker stays as text.
  return { before: template.slice(0, at), after: template.slice(at + GAP.length) };
}

/**
 * A sentence part as separate words, so the words after the gap wrap one at a time
 * like running text. A single text block cannot flow around the gap: it drops to
 * the next line whole as soon as it does not fit beside it. Spaces stay attached to
 * the word before them, so "___." keeps its full stop against the gap.
 */
function Words({ text, testID }: { readonly text: string; readonly testID: string }): ReactNode {
  if (text.length === 0) return null;
  const words = text.match(/\s+|\S+\s*/g) ?? [];
  return words.map((word, at) => (
    <Text key={at} token="body-l" testID={`${testID}-${at}`}>
      {word}
    </Text>
  ));
}

/**
 * `fill_blank`. Chips report the chosen id; typing reports the text.
 * `24 §5` P53, delegated default: tapping the chosen chip again reports `null`. A mis-tap has to
 * be reversible, and the parent decides the gap is unanswered.
 */
export function BlankInput({
  template,
  chips,
  value,
  onChange,
  disabled = false,
  fullWidth = false,
  placeholder,
  gapLength,
  testID,
}: BlankInputProps): ReactNode {
  const theme = useTheme();
  const { t } = useLocale();
  const { before, after } = splitTemplate(template);
  // `24 §5` P53, delegated default: an empty `chips` list cannot be tapped, so the gap stays a text field.
  const chipList = chips !== undefined && chips.length > 0 ? chips : null;
  const selected =
    chipList !== null && value?.kind === 'chip'
      ? chipList.find((chip) => chip.id === value.id)
      : undefined;
  const typed = chipList === null && value?.kind === 'text' ? value.text : '';
  const face = textStyle('body-l', hasBangla(typed) ? 'bangla' : 'latin');
  const hint = placeholder ?? t('lesson.typeHere');
  // Chips stay an inline gap. `fullWidth` is the typed-answer field only.
  const block = fullWidth && chipList === null;
  // The answer's width, measured in the field's own font from a run of zeros (the
  // CSS `ch` convention: a zero is a little wider than an average letter, which
  // leaves the caret room). Until it is measured, the fixed width stands in.
  const [answerWidth, setAnswerWidth] = useState<number | null>(null);
  const sample = gapLength !== undefined && gapLength > 0 ? '0'.repeat(gapLength) : null;

  const gapStyle = {
    minWidth: spaceAt(10),
    minHeight: layout.minTouchTarget,
    paddingHorizontal: spaceAt(2),
    borderBottomWidth: 1,
    borderBottomColor: theme.colors['border/strong'],
    justifyContent: 'center' as const,
  };

  const metrics = {
    fontFamily: face.fontFamily,
    fontSize: face.fontSize * theme.fontScale,
    lineHeight: face.lineHeight * theme.fontScale,
    color: theme.colors['text/primary'],
  };

  const input = (
    <TextInput
      testID="blank-input"
      value={typed}
      editable={!disabled}
      onChangeText={(text) => {
        if (disabled) return;
        onChange({ kind: 'text', text });
      }}
      accessibilityLabel={hint}
      placeholder={hint}
      placeholderTextColor={theme.colors['text/tertiary']}
      // Graded exact text. An OS autocorrect would change the string we
      // report, and the learner would be marked wrong for a correction
      // they did not type.
      autoCapitalize="none"
      autoCorrect={false}
      style={
        block
          ? {
              width: '100%',
              minHeight: layout.minTouchTarget,
              paddingHorizontal: spaceAt(2),
              borderBottomWidth: 1,
              borderBottomColor: theme.colors['border/strong'],
              ...metrics,
            }
          : // A width that does not follow the text: a gap that grew with each letter
            // re-wrapped the sentence and redrew the word on every keystroke (P112).
            {
              ...gapStyle,
              width:
                sample !== null && answerWidth !== null
                  ? answerWidth + 2 * spaceAt(2)
                  : layout.typedGapWidth,
              maxWidth: '100%',
              ...metrics,
            }
      }
    />
  );

  return (
    <Stack
      gap={4}
      {...(testID !== undefined ? { testID } : {})}
      {...(block ? { style: { width: '100%', opacity: disabled ? opacity.disabled : 1 } } : {})}
    >
      {block ? (
        input
      ) : (
        <View
          style={{
            flexDirection: 'row',
            flexWrap: 'wrap',
            alignItems: 'center',
            opacity: disabled ? opacity.disabled : 1,
          }}
        >
          {sample !== null && chipList === null ? (
            <NativeText
              testID="blank-measure"
              aria-hidden
              onLayout={(event) => setAnswerWidth(event.nativeEvent.layout.width)}
              style={{ ...metrics, position: 'absolute', opacity: 0 }}
            >
              {sample}
            </NativeText>
          ) : null}
          <Words text={before} testID="blank-before" />
          {chipList !== null ? (
            <View
              testID="blank-slot"
              {...(selected === undefined ? { accessibilityLabel: t('lesson.blank') } : {})}
              style={gapStyle}
            >
              {selected !== undefined ? (
                <Text token="body-l" color="brand/text">
                  {selected.text}
                </Text>
              ) : null}
            </View>
          ) : (
            input
          )}
          <Words text={after} testID="blank-after" />
        </View>
      )}
      {chipList !== null ? (
        <Stack gap={3}>
          {chipList.map((chip) => {
            const chosen = selected?.id === chip.id;
            return (
              <OptionChip
                key={chip.id}
                id={chip.id}
                label={chip.text}
                state={chosen ? 'selected' : 'default'}
                disabled={disabled}
                onPress={(id) => {
                  if (disabled) return;
                  onChange(chosen ? null : { kind: 'chip', id });
                }}
              />
            );
          })}
        </Stack>
      ) : null}
    </Stack>
  );
}
