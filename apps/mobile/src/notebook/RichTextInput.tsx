import { memo, useMemo } from 'react';
import {
  Platform,
  Text as NativeText,
  TextInput,
  View,
  type TextInputSelectionChangeEvent,
  type TextStyle,
} from 'react-native';
import { NOTE_LIMITS, type NoteMarkType } from '@boro/schemas';
import { fontFace, fontFamily, layout, radius, textStyle } from '@boro/tokens';
import { Pressable, Text, spaceAt, useLocale, useTheme } from '@boro/ui';
import { runsOf, type EditorState, type Selection } from './editor';
import { MARK_LABEL, TOOLBAR } from './view';

/**
 * The Notebook's rich-text field (T-047b, `24 §5` P125): one plain `TextInput` whose
 * text is drawn as nested `<Text>` runs, one per stretch of the same marks. No native
 * module and no WebView, so it runs in Expo Go. The model is `editor.ts`; this only
 * draws it and reports what the input did.
 *
 * On the web (react-native-web ignores a `TextInput`'s children) the text is shown
 * plain; the marks are still kept and saved.
 */
export interface RichTextInputProps {
  readonly state: EditorState;
  readonly onChangeText: (next: string) => void;
  readonly onSelectionChange: (selection: Selection) => void;
  /** Set for one render when an edit rule moved the caret; null otherwise. */
  readonly forcedSelection: Selection | null;
  readonly editable: boolean;
  readonly placeholder: string;
  readonly accessibilityLabel: string;
  readonly testID?: string;
}

export const RichTextInput = memo(function RichTextInput({
  state,
  onChangeText,
  onSelectionChange,
  forcedSelection,
  editable,
  placeholder,
  accessibilityLabel,
  testID,
}: RichTextInputProps): React.ReactElement {
  const theme = useTheme();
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
  const runs = useMemo(() => runsOf(state), [state]);
  const plainOnly = Platform.OS === 'web';

  return (
    <TextInput
      multiline
      scrollEnabled={false}
      editable={editable}
      onChangeText={onChangeText}
      onSelectionChange={(e: TextInputSelectionChangeEvent) =>
        onSelectionChange(e.nativeEvent.selection)
      }
      {...(forcedSelection !== null ? { selection: forcedSelection } : {})}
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
              style={run.marks.length === 0 ? undefined : run.marks.map((m) => markStyle[m])}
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
