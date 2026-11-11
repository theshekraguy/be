import { Fragment, type ReactNode } from 'react';
import { Text as RNText, type StyleProp, type TextStyle } from 'react-native';
import { textStyle, type SemanticToken, type TypeToken } from '@boro/tokens';
import { useTheme } from '../theme/useTheme.js';
import { hasBangla, splitScriptRuns } from '../text/script.js';

export interface TextProps {
  /** One of the `04 §4.2` tokens. There is no free-form size prop, by design. */
  readonly token: TypeToken;
  readonly color?: SemanticToken;
  readonly children: string | number | ReadonlyArray<string | number>;
  readonly align?: 'left' | 'center' | 'right';
  readonly numberOfLines?: number;
  readonly style?: StyleProp<TextStyle>;
  readonly accessibilityRole?: 'header' | 'text' | 'link';
  readonly testID?: string;
}

/**
 * Token-typed text, and the one place that decides which font face a glyph gets.
 *
 * Two rules it enforces so no caller has to remember them:
 *
 * 1. **Mixed scripts are segmented.** `04 §4.1` prescribes a CSS font stack for
 *    mixed runs, which RN has no equivalent for — one node, one family. So the
 *    string is split into script runs and each gets its own face. Without this,
 *    Bangla inside a Latin run falls to an OS font and loses its line height.
 * 2. **Any Bangla takes the Bangla line height.** `lineHeightBn` applies to the
 *    whole block, not per run: conjuncts and reph stack vertically, and a mixed
 *    line sized for Latin clips them (CLAUDE.md §8).
 *
 * Children are text, not arbitrary nodes. An interleaved `<Text>` child would
 * bypass the segmentation above and is the exact mistake this prop type prevents.
 */
export function Text({
  token,
  color = 'text/primary',
  children,
  align,
  numberOfLines,
  style,
  accessibilityRole,
  testID,
}: TextProps): ReactNode {
  const theme = useTheme();
  const content = (Array.isArray(children) ? children : [children]).join('');
  const bangla = hasBangla(content);

  // The block style: line height and tracking come from the Bangla variant when any
  // Bangla is present, the family from whichever script the first run turns out to be.
  const block = textStyle(token, bangla ? 'bangla' : 'latin');
  const runs = splitScriptRuns(content);
  const needsSegmenting = runs.length > 1;

  const base: TextStyle = {
    fontFamily: block.fontFamily,
    fontSize: block.fontSize * theme.fontScale,
    lineHeight: block.lineHeight * theme.fontScale,
    fontWeight: block.fontWeight as TextStyle['fontWeight'],
    letterSpacing: block.letterSpacing,
    color: theme.colors[color],
    ...(align !== undefined ? { textAlign: align } : {}),
    ...(block.fontVariant !== undefined ? { fontVariant: [...block.fontVariant] } : {}),
  };

  return (
    <RNText
      style={[base, style]}
      {...(numberOfLines !== undefined ? { numberOfLines } : {})}
      {...(accessibilityRole !== undefined ? { accessibilityRole } : {})}
      {...(testID !== undefined ? { testID } : {})}
      // `04 §4.2` requires the OS setting to be honoured up to 200%; the scale is
      // applied above and clamped in the provider, so RN must not scale again.
      allowFontScaling={false}
    >
      {needsSegmenting
        ? runs.map((run, i) => (
            <Fragment key={`${run.script}-${i}`}>
              <RNText
                style={{ fontFamily: textStyle(token, run.script).fontFamily }}
                allowFontScaling={false}
              >
                {run.text}
              </RNText>
            </Fragment>
          ))
        : content}
    </RNText>
  );
}
