import type { ReactNode } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import { nativeTokens, radius, type RadiusToken, type SemanticToken } from '@boro/tokens';
import { useTheme } from '../theme/useTheme.js';

/** Index into the 8 pt grid (`04 §6`). There is no raw-number padding prop. */
export type SpaceIndex = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13;

export interface BoxProps {
  readonly children?: ReactNode;
  readonly padding?: SpaceIndex;
  readonly paddingX?: SpaceIndex;
  readonly paddingY?: SpaceIndex;
  readonly background?: SemanticToken;
  readonly borderRadius?: RadiusToken;
  readonly borderColor?: SemanticToken;
  readonly grow?: boolean;
  readonly style?: StyleProp<ViewStyle>;
  readonly testID?: string;
}

export function spaceAt(index: SpaceIndex): number {
  // `nativeTokens.space` is a readonly tuple, so the index is checked at compile time.
  return nativeTokens.space[index];
}

export function Box({
  children,
  padding,
  paddingX,
  paddingY,
  background,
  borderRadius,
  borderColor,
  grow,
  style,
  testID,
}: BoxProps): ReactNode {
  const theme = useTheme();
  const resolved: ViewStyle = {
    ...(padding !== undefined ? { padding: spaceAt(padding) } : {}),
    ...(paddingX !== undefined ? { paddingHorizontal: spaceAt(paddingX) } : {}),
    ...(paddingY !== undefined ? { paddingVertical: spaceAt(paddingY) } : {}),
    ...(background !== undefined ? { backgroundColor: theme.colors[background] } : {}),
    ...(borderRadius !== undefined ? { borderRadius: radius[borderRadius] } : {}),
    ...(borderColor !== undefined
      ? { borderColor: theme.colors[borderColor], borderWidth: 1 }
      : {}),
    ...(grow === true ? { flexGrow: 1 } : {}),
  };
  return (
    <View style={[resolved, style]} {...(testID !== undefined ? { testID } : {})}>
      {children}
    </View>
  );
}
