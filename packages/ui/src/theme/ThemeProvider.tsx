import { createContext, useMemo, type ReactNode } from 'react';
import { useColorScheme, useWindowDimensions, PixelRatio } from 'react-native';
import { MAX_FONT_SCALE, resolveTheme, type ThemeName } from '@boro/tokens';
import type { Appearance, Theme } from './types.js';

/**
 * The theme provider. Lives in `packages/ui` rather than `apps/mobile` because the
 * primitives below it need the theme at render time, and `packages/*` may never
 * import `apps/*` (CLAUDE.md §3.1). `apps/mobile` mounts and configures it.
 *
 * There is no default value: a component rendered outside the provider should fail
 * loudly in development rather than silently pick light theme and then look wrong
 * in dark. `useTheme` throws with a message that names the fix.
 */
export const ThemeContext = createContext<Theme | null>(null);

export interface ThemeProviderProps {
  readonly children: ReactNode;
  /** The learner's choice. `system` (the default) follows the OS. */
  readonly appearance?: Appearance;
  /**
   * `lite` mode. `apps/mobile` passes `detectLiteMode(...)`; stories and tests pass
   * it directly. Undefined means "not lite", never "detect it here" — detection
   * needs device APIs this package must not reach for.
   */
  readonly lite?: boolean;
  readonly reduceMotion?: boolean;
  /** Overrides the measured OS scale. Used by the 200% dynamic-type stories. */
  readonly fontScale?: number;
}

export function ThemeProvider({
  children,
  appearance = 'system',
  lite = false,
  reduceMotion = false,
  fontScale,
}: ThemeProviderProps): ReactNode {
  const osScheme = useColorScheme();
  // Subscribing to dimensions is what makes the measured font scale reactive: RN
  // reports a font-scale change through this hook, not through an event of its own.
  useWindowDimensions();
  const measuredScale = PixelRatio.getFontScale();

  const value = useMemo<Theme>(() => {
    const name: ThemeName = appearance === 'system' ? (osScheme ?? 'light') : appearance;
    const scale = fontScale ?? measuredScale;
    return {
      name,
      colors: resolveTheme(name),
      lite,
      reduceMotion,
      // Clamped, not ignored: `04 §4.2` requires 200% to work, and beyond the cap
      // `title-l` + `body-l` clip on a 360 dp screen.
      fontScale: Math.min(Math.max(scale, 1), MAX_FONT_SCALE),
    };
  }, [appearance, osScheme, lite, reduceMotion, fontScale, measuredScale]);

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}
