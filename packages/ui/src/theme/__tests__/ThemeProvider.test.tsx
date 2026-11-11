import { describe, expect, it } from 'vitest';
import { render } from '@testing-library/react';
import { MAX_FONT_SCALE, semantic } from '@boro/tokens';
import { ThemeProvider, type ThemeProviderProps } from '../ThemeProvider.js';
import { useTheme } from '../useTheme.js';
import type { Theme } from '../types.js';

/**
 * Renders the provider and hands back the theme the tree below it sees. A ref box
 * rather than a bare `let`, because TS cannot narrow a variable assigned inside a
 * render callback and types it `never`.
 */
function captureTheme(props: Partial<Omit<ThemeProviderProps, 'children'>> = {}): Theme {
  const box: { current: Theme | null } = { current: null };
  function Probe(): null {
    box.current = useTheme();
    return null;
  }
  render(
    <ThemeProvider {...props}>
      <Probe />
    </ThemeProvider>,
  );
  if (box.current === null) throw new Error('the provider rendered no theme');
  return box.current;
}

describe('ThemeProvider', () => {
  it('resolves an explicit appearance, ignoring the OS', () => {
    for (const appearance of ['light', 'dark'] as const) {
      const theme = captureTheme({ appearance });
      expect(theme.name).toBe(appearance);
      expect(theme.colors['bg/page']).toBe(semantic[appearance]['bg/page']);
    }
  });

  it('falls back to light when the OS reports no preference', () => {
    // The jsdom stub answers "no match" for every query, which is the same state
    // as a device with no preference set.
    expect(captureTheme().name).toBe('light');
  });

  it('clamps the font scale to 200% (04 §4.2)', () => {
    expect(captureTheme({ fontScale: 4 }).fontScale).toBe(MAX_FONT_SCALE);
  });

  it('never scales below 1, so a shrunk OS setting cannot break layout', () => {
    expect(captureTheme({ fontScale: 0.5 }).fontScale).toBe(1);
  });

  it('defaults lite and reduceMotion off rather than guessing', () => {
    // Detection needs device APIs `packages/ui` must not reach for (CLAUDE.md §3.1),
    // so `apps/mobile` passes the answer in.
    const theme = captureTheme();
    expect(theme.lite).toBe(false);
    expect(theme.reduceMotion).toBe(false);
  });

  it('passes lite and reduceMotion through when given', () => {
    const theme = captureTheme({ lite: true, reduceMotion: true });
    expect(theme.lite).toBe(true);
    expect(theme.reduceMotion).toBe(true);
  });

  it('throws a message naming the fix when used outside the provider', () => {
    function Orphan(): null {
      useTheme();
      return null;
    }
    expect(() => render(<Orphan />)).toThrow(/ThemeProvider/);
  });

  it('resolves every semantic token in both themes', () => {
    for (const appearance of ['light', 'dark'] as const) {
      const theme = captureTheme({ appearance });
      expect(Object.keys(theme.colors).length).toBe(Object.keys(semantic[appearance]).length);
      for (const [token, value] of Object.entries(theme.colors)) {
        expect(value, token).toMatch(/^#|^rgb/);
      }
    }
  });
});
