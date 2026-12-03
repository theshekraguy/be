import type { ReactNode } from 'react';
import type { ImageStyle, StyleProp } from 'react-native';
import { Image, type ImageSource } from 'expo-image';
import { space } from '@boro/tokens';

/** A mascot's square box, from the space scale (R5). The art keeps its own margin inside it. */
export const MASCOT_SIZES = {
  sm: space[11],
  md: space[12],
  lg: space[13],
} as const;

export type MascotSize = keyof typeof MASCOT_SIZES;

/** One mascot drawing (`04 §1.2`): a bundled asset in the app, a URL in Storybook. */
export type MascotArt = ImageSource | number | string;

export interface MascotProps {
  readonly art: MascotArt;
  readonly size: MascotSize;
  readonly style?: StyleProp<ImageStyle>;
  readonly testID?: string;
}

/**
 * A member of the mascot cast, drawn from its SVG with `expo-image`. Always
 * decorative and never focused by the screen reader (`accessible={false}`): the
 * words beside a mascot carry the meaning, and a mascot never carries information
 * on its own (`04 §1.2`). No other a11y props: on web `expo-image` passes them to
 * the DOM, where React rejects them.
 * This package imports no art; the app passes the file in.
 */
export function Mascot({ art, size, style, testID }: MascotProps): ReactNode {
  const box = MASCOT_SIZES[size];
  return (
    <Image
      source={art}
      style={[{ width: box, height: box }, style]}
      contentFit="contain"
      accessible={false}
      {...(testID !== undefined ? { testID } : {})}
    />
  );
}
