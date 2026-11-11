import type { ReactElement, ReactNode } from 'react';
import { render, type RenderResult } from '@testing-library/react';
import { ThemeProvider, type ThemeProviderProps } from '../theme/ThemeProvider.js';
import { HapticsProvider, type PlayHaptic } from '../platform/HapticsProvider.js';

export function renderWithTheme(
  ui: ReactElement,
  opts: Partial<Omit<ThemeProviderProps, 'children'>> & { readonly play?: PlayHaptic } = {},
): RenderResult {
  const { play, ...theme } = opts;
  const wrap = (children: ReactNode): ReactElement =>
    play === undefined ? (
      <ThemeProvider {...theme}>{children}</ThemeProvider>
    ) : (
      <ThemeProvider {...theme}>
        <HapticsProvider play={play}>{children}</HapticsProvider>
      </ThemeProvider>
    );
  return render(wrap(ui));
}
