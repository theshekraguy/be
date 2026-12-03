/**
 * A DOM stand-in for `expo-image`, used only by Vitest and Storybook.
 *
 * `expo-image`'s web build reaches for `expo-modules-core`, which needs the Expo
 * runtime that neither pipeline has. The stand-in renders a plain `<img>` and keeps
 * the props a test asserts on: the source, the size and the tint. It proves which
 * art a badge asks for, not how Android draws it; that is checked on a phone and on
 * Expo web (`22 §12`).
 */
import type { CSSProperties, ReactNode } from 'react';

export type ImageSource = { readonly uri?: string };

interface Props {
  readonly source: ImageSource | number | string;
  readonly style?: { readonly width?: number; readonly height?: number } & Record<string, unknown>;
  readonly tintColor?: string;
  readonly testID?: string;
}

function srcOf(source: Props['source']): string {
  if (typeof source === 'string') return source;
  if (typeof source === 'number') return String(source);
  return source.uri ?? '';
}

export function Image({ source, style, tintColor, testID }: Props): ReactNode {
  return (
    <img
      src={srcOf(source)}
      alt=""
      aria-hidden
      width={style?.width}
      height={style?.height}
      style={style as CSSProperties}
      data-testid={testID}
      data-tint={tintColor}
    />
  );
}
