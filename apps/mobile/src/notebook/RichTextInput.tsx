import { memo, useCallback, useEffect, useMemo, useRef } from 'react';
import {
  Platform,
  Text as NativeText,
  TextInput,
  View,
  type TextInputInstance,
  type TextInputSelectionChangeEvent,
  type TextStyle,
} from 'react-native';
import { NOTE_LIMITS, type NoteMarkType } from '@boro/schemas';
import { fontFace, fontFamily, layout, radius, textStyle } from '@boro/tokens';
import { Pressable, Text, spaceAt, useLocale, useTheme } from '@boro/ui';
import {
  pendingCaret,
  runsOf,
  settleCaret,
  type EditorState,
  type PendingCaret,
  type Selection,
} from './editor';
import { MARK_LABEL, TOOLBAR } from './view';

/**
 * What the field was last sent. It lags the model while the learner types where the
 * field already shows the right thing (`fieldShowsEdit`, P156), so a keystroke is not
 * echoed back into the field. `edition` counts the sends.
 */
export interface ShownRuns {
  readonly state: EditorState;
  readonly edition: number;
}

/**
 * The Notebook's rich-text field (T-047b, `24 §5` P125): one plain `TextInput` whose
 * text is drawn as nested `<Text>` runs, one per stretch of the same marks. No native
 * module and no WebView, so it runs in Expo Go. The model is `editor.ts`; this only
 * draws it and reports what the input did.
 *
 * On the web (react-native-web ignores a `TextInput`'s children) the text is shown
 * plain; the marks are still kept and saved.
 *
 * On Android the runs are sent only when the field cannot already show them, and an
 * edit rule's caret is set by command and held until the field reports it (P156).
 */
export interface RichTextInputProps {
  /** The model: what the web field's `value` is. */
  readonly state: EditorState;
  /** What the native field draws as runs. */
  readonly shown: ShownRuns;
  readonly onChangeText: (next: string) => void;
  readonly onSelectionChange: (selection: Selection) => void;
  /**
   * Where an edit rule put the caret: a new object per request, null when none has.
   * The field is held there until it reports it (`settleCaret`).
   */
  readonly caretRequest: Selection | null;
  readonly editable: boolean;
  readonly placeholder: string;
  readonly accessibilityLabel: string;
  readonly testID?: string;
}

export const RichTextInput = memo(function RichTextInput({
  state,
  shown,
  onChangeText,
  onSelectionChange,
  caretRequest,
  editable,
  placeholder,
  accessibilityLabel,
  testID,
}: RichTextInputProps): React.ReactElement {
  const theme = useTheme();
  const input = useRef<TextInputInstance>(null);
  const pending = useRef<PendingCaret | null>(null);
  // The body is mixed Bangla and English: the Bangla face covers both, and its line
  // height keeps conjuncts unclipped (CLAUDE.md §8).
  const face = textStyle('body-l', 'bangla');
  const lineHeight = face.lineHeight * theme.fontScale;
  const markStyle = useMemo<Record<NoteMarkType, TextStyle>>(
    () => ({
      bold: { fontFamily: fontFace(fontFamily.uiBangla, 700) },
      // No italic face is shipped (`04 §4.1`); Android slants the regular one.
      italic: { fontStyle: 'italic' },
      // Gold always takes dark text (`04 §3.4`), in both themes.
      highlight: {
        backgroundColor: theme.colors['reward/fill'],
        color: theme.colors['text/on-gold'],
      },
    }),
    [theme.colors],
  );
  const runs = useMemo(() => runsOf(shown.state), [shown.state]);
  // Every send must differ from the last one, or Fabric keeps the field as it is
  // (`AndroidTextInputShadowNode::updateStateIfNeeded` compares the runs' content).
  // A rule can produce exactly the runs last sent while the field shows other text,
  // so alternate sends carry a decoration colour — inert without a decoration line.
  const edition = useMemo<TextStyle | null>(
    () => (shown.edition % 2 === 1 ? { textDecorationColor: theme.colors['text/primary'] } : null),
    [shown.edition, theme.colors],
  );
  const plainOnly = Platform.OS === 'web';

  // On Android the caret goes in by command, held until the field reports it there:
  // a `selection` prop sent with the new text lands before it (see `CARET_REASSERTS`).
  // The web input takes `selection` with its value, in one DOM update.
  useEffect(() => {
    if (plainOnly || caretRequest === null) return;
    pending.current = pendingCaret(caretRequest);
    input.current?.setSelection(caretRequest.start, caretRequest.end);
  }, [caretRequest, plainOnly]);

  const onSelection = useCallback(
    (e: TextInputSelectionChangeEvent) => {
      const reported = e.nativeEvent.selection;
      const settled = settleCaret(pending.current, reported);
      pending.current = settled.pending;
      if (settled.reassert !== null) {
        input.current?.setSelection(settled.reassert.start, settled.reassert.end);
      }
      onSelectionChange(reported);
    },
    [onSelectionChange],
  );

  return (
    <TextInput
      ref={input}
      multiline
      scrollEnabled={false}
      editable={editable}
      onChangeText={onChangeText}
      onSelectionChange={onSelection}
      {...(plainOnly && caretRequest !== null ? { selection: caretRequest } : {})}
      {...(plainOnly ? { value: state.text } : {})}
      placeholder={placeholder}
      placeholderTextColor={theme.colors['text/tertiary']}
      accessibilityLabel={accessibilityLabel}
      maxLength={NOTE_LIMITS.bodyPlainChars}
      allowFontScaling={false}
      underlineColorAndroid="transparent"
      textAlignVertical="top"
      testID={testID}
      style={{
        fontFamily: face.fontFamily,
        fontSize: face.fontSize * theme.fontScale,
        lineHeight,
        color: theme.colors['text/primary'],
        minHeight: layout.noteEditorMinHeight,
        paddingVertical: spaceAt(2),
        paddingHorizontal: 0,
      }}
    >
      {plainOnly
        ? undefined
        : runs.map((run, i) => (
            <NativeText
              // Runs have no identity beyond their place; the input re-lays them out anyway.
              key={i}
              style={[edition, ...run.marks.map((m) => markStyle[m])]}
            >
              {run.text}
            </NativeText>
          ))}
    </TextInput>
  );
});

export interface FormatToolbarProps {
  readonly active: readonly NoteMarkType[];
  readonly inList: boolean;
  readonly disabled: boolean;
  readonly onMark: (mark: NoteMarkType) => void;
  readonly onBullet: () => void;
}

/**
 * Bold, italic, highlight and list, acting on the field's selection. Each label is drawn
 * in its own style, so the bar explains itself in either language.
 */
export function FormatToolbar({
  active,
  inList,
  disabled,
  onMark,
  onBullet,
}: FormatToolbarProps): React.ReactElement {
  const { t } = useLocale();
  const theme = useTheme();
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spaceAt(2) }}>
      {TOOLBAR.map((tool) => {
        const on = tool.kind === 'mark' ? active.includes(tool.mark) : inList;
        const label = tool.kind === 'mark' ? t(MARK_LABEL[tool.mark]) : t('notebook.bullet');
        const key = tool.kind === 'mark' ? tool.mark : 'bullet';
        return (
          <Pressable
            key={key}
            accessibilityRole="button"
            accessibilityLabel={label}
            accessibilityState={{ selected: on, disabled }}
            disabled={disabled}
            onPress={() => (tool.kind === 'mark' ? onMark(tool.mark) : onBullet())}
            haptic="buttonPress"
            testID={`notebook-tool-${key}`}
            style={{
              minHeight: layout.minTouchTarget,
              minWidth: layout.minTouchTarget,
              justifyContent: 'center',
              alignItems: 'center',
              paddingHorizontal: spaceAt(3),
              borderRadius: radius.md,
              backgroundColor: theme.colors[on ? 'brand/tint' : 'bg/surface-sunken'],
              borderWidth: 1,
              borderColor: theme.colors[on ? 'brand/fill' : 'border/hairline'],
            }}
          >
            <ToolLabel kind={key} label={label} on={on} />
          </Pressable>
        );
      })}
    </View>
  );
}

function ToolLabel({
  kind,
  label,
  on,
}: {
  readonly kind: NoteMarkType | 'bullet';
  readonly label: string;
  readonly on: boolean;
}): React.ReactElement {
  const theme = useTheme();
  if (kind === 'highlight') {
    return (
      <View
        style={{
          backgroundColor: theme.colors['reward/fill'],
          borderRadius: radius.sm,
          paddingHorizontal: spaceAt(1),
        }}
      >
        <Text token="label-m" color="text/on-gold">
          {label}
        </Text>
      </View>
    );
  }
  return (
    <Text
      token="label-m"
      color={on ? 'brand/text' : 'text/primary'}
      style={
        kind === 'bold'
          ? { fontFamily: fontFace(fontFamily.uiBangla, 700) }
          : kind === 'italic'
            ? { fontStyle: 'italic' }
            : undefined
      }
    >
      {kind === 'bullet' ? `• ${label}` : label}
    </Text>
  );
}
