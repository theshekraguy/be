import type { ReactNode } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import { Box, spaceAt, type SpaceIndex } from './Box.js';

export interface StackProps {
  readonly children?: ReactNode;
  /** Index into the 8 pt grid. */
  readonly gap?: SpaceIndex;
  readonly align?: 'flex-start' | 'center' | 'flex-end' | 'stretch';
  readonly justify?: 'flex-start' | 'center' | 'flex-end' | 'space-between';
  readonly grow?: boolean;
  readonly wrap?: boolean;
  readonly style?: StyleProp<ViewStyle>;
  readonly testID?: string;
}

function stack(direction: 'column' | 'row') {
  return function Stacked({
    children,
    gap,
    align,
    justify,
    grow,
    wrap,
    style,
    testID,
  }: StackProps): ReactNode {
    const resolved: ViewStyle = {
      flexDirection: direction,
      ...(gap !== undefined ? { gap: spaceAt(gap) } : {}),
      ...(align !== undefined ? { alignItems: align } : {}),
      ...(justify !== undefined ? { justifyContent: justify } : {}),
      ...(grow === true ? { flexGrow: 1 } : {}),
      ...(wrap === true ? { flexWrap: 'wrap' } : {}),
    };
    return (
      <View style={[resolved, style]} {...(testID !== undefined ? { testID } : {})}>
        {children}
      </View>
    );
  };
}

/** Vertical stack. `row` is `HStack` — `flexDirection` is never passed as a prop, so
 *  a layout cannot be flipped by a conditional and become RTL-unsafe (`04 §6.5`). */
export const Stack = stack('column');
export const HStack = stack('row');

export interface SpacerProps {
  readonly size: SpaceIndex;
}

export function Spacer({ size }: SpacerProps): ReactNode {
  return <Box style={{ width: spaceAt(size), height: spaceAt(size) }} />;
}

export interface DividerProps {
  readonly inset?: SpaceIndex;
}

export function Divider({ inset }: DividerProps): ReactNode {
  return (
    <Box
      borderColor="border/hairline"
      style={{
        borderWidth: 0,
        borderBottomWidth: 1,
        ...(inset !== undefined ? { marginHorizontal: spaceAt(inset) } : {}),
      }}
    />
  );
}
