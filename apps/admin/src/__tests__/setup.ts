/**
 * jsdom has no `matchMedia`. `react-native-web` reads it for the colour scheme,
 * and the shell reads it for reduced motion. The stub answers "no match", so a
 * test gets the light theme and full motion.
 */
import { afterEach, vi } from 'vitest';
import { cleanup } from '@testing-library/react';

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

window.scrollTo = () => undefined;

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
