/**
 * A DOM stand-in for `react-native-svg`, used only by Vitest and Storybook.
 *
 * `react-native-svg`'s entry reaches its Fabric codegen, which imports React
 * Native's Flow-typed internals through paths the `react-native` → `react-native-web`
 * alias does not cover. Rather than alias a dozen internal paths, the test and story
 * pipelines render real DOM `<svg>`, which is what `Icon`'s props describe anyway:
 * a viewBox, a size, a stroke and a path.
 *
 * This means the icon tests prove the props, sizing and accessibility wiring — not
 * the native renderer. The native path is verified on a physical Android phone
 * (`22 §12`).
 */
import type { ReactNode } from 'react';

type Props = Record<string, unknown> & { readonly children?: ReactNode };

function dom(tag: 'svg' | 'path') {
  return function Element({ children, ...rest }: Props): ReactNode {
    const attrs: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(rest)) {
      if (value === undefined) continue;
      // RN prop names → DOM/ARIA attribute names.
      if (key === 'accessibilityLabel') attrs['aria-label'] = value;
      else if (key === 'accessibilityElementsHidden') attrs['aria-hidden'] = value;
      else if (key === 'accessibilityRole') attrs['role'] = value === 'image' ? 'img' : value;
      else if (key === 'importantForAccessibility') continue;
      else if (key === 'testID') attrs['data-testid'] = value;
      else if (key === 'strokeWidth') attrs['stroke-width'] = value;
      else if (key === 'strokeLinecap') attrs['stroke-linecap'] = value;
      else if (key === 'strokeLinejoin') attrs['stroke-linejoin'] = value;
      else attrs[key] = value;
    }
    const Tag = tag as unknown as React.ElementType;
    return <Tag {...attrs}>{children}</Tag>;
  };
}

export const Svg = dom('svg');
export const Path = dom('path');
export default Svg;
