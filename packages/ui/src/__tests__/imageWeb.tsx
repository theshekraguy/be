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

type Style = { readonly width?: number; readonly height?: number } & Record<string, unknown>;

interface Props {
  readonly source: ImageSource | number | string;
  readonly style?: Style | readonly (Style | undefined | null | false)[];
  readonly tintColor?: string;
  readonly testID?: string;
}

function srcOf(source: Props['source']): string {
  if (typeof source === 'string') return source;
  if (typeof source === 'number') return String(source);
  return source.uri ?? '';
}

/** RN takes a style array; the DOM takes one object. Later entries win, as in RN. */
function flat(style: Props['style']): Style | undefined {
  if (style === undefined) return undefined;
  if (!Array.isArray(style)) return style as Style;
  return Object.assign({}, ...style.filter(Boolean)) as Style;
}

export function Image({ source, style: raw, tintColor, testID }: Props): ReactNode {
  const style = flat(raw);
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
