import { useContext } from 'react';
import type { SemanticToken } from '@boro/tokens';
import { ThemeContext } from './ThemeProvider.js';
import type { Theme } from './types.js';

export function useTheme(): Theme {
  const theme = useContext(ThemeContext);
  if (theme === null) {
    throw new Error(
      'useTheme() was called outside <ThemeProvider>. Wrap the tree in ' +
        'apps/mobile/app/_layout.tsx, or in a story decorator.',
    );
  }
  return theme;
}

/** Resolves one semantic colour — the common case, and it reads better inline. */
export function useColor(token: SemanticToken): string {
  return useTheme().colors[token];
}
