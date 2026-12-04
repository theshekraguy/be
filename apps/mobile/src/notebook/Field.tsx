import { TextInput, type TextInputProps } from 'react-native';
import { layout, textStyle } from '@boro/tokens';
import { Box, spaceAt, useTheme } from '@boro/ui';

/**
 * A one-line text field on a sunken box — the My Words field's look (T-046), shared by
 * the Notebook's search box, folder name and note title. Bangla face and line height,
 * since the hint and most of what is typed are Bangla (CLAUDE.md §8).
 */
export function Field({
  value,
  onChangeText,
  placeholder,
  accessibilityLabel,
  maxLength,
  token = 'body-m',
  testID,
  ...rest
}: {
  readonly value: string;
  readonly onChangeText: (next: string) => void;
  readonly placeholder: string;
  readonly accessibilityLabel: string;
  readonly maxLength: number;
  readonly token?: 'body-m' | 'title-s';
  readonly testID?: string;
} & Pick<TextInputProps, 'returnKeyType' | 'onSubmitEditing' | 'autoFocus'>): React.ReactElement {
  const theme = useTheme();
  const face = textStyle(token, 'bangla');
  return (
    <Box
      background="bg/surface-sunken"
      borderColor="border/strong"
      borderRadius="md"
      paddingX={3}
      style={{ minHeight: layout.minTouchTarget, justifyContent: 'center' }}
    >
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={theme.colors['text/tertiary']}
        accessibilityLabel={accessibilityLabel}
        maxLength={maxLength}
        allowFontScaling={false}
        underlineColorAndroid="transparent"
        testID={testID}
        {...rest}
        style={{
          fontFamily: face.fontFamily,
          fontSize: face.fontSize * theme.fontScale,
          lineHeight: face.lineHeight * theme.fontScale,
          color: theme.colors['text/primary'],
          paddingVertical: spaceAt(2),
        }}
      />
    </Box>
  );
}
