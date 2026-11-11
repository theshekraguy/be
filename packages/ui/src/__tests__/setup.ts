/**
 * Test setup. Components render through `react-native-web` in jsdom (see
 * `vitest.config.ts` for what that does and does not prove).
 */
import { afterEach, vi } from 'vitest';
import { cleanup } from '@testing-library/react';

/**
 * jsdom has no `matchMedia`, and `react-native-web` uses it for `useColorScheme`
 * and `prefers-reduced-motion`. The stub always answers "no match", so a test gets
 * light theme and full motion unless it passes `appearance`/`reduceMotion`
 * explicitly — which is what the theme tests do.
 */
{
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: (query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }),
  });
}

afterEach(() => {
  cleanup();
});
