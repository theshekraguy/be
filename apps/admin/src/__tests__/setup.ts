/**
 * jsdom has no `matchMedia`. `react-native-web` reads it for the colour scheme,
 * and the shell reads it for reduced motion. The stub answers "no match", so a
 * test gets the light theme and full motion.
 */
import { afterEach, vi } from 'vitest';
import { cleanup, configure } from '@testing-library/react';

/**
 * The default wait is 1s. With coverage, the first render of a screen — the
 * router pulls in every page — can take longer than that, so `findBy` gives
 * up while the list is still "Loading…".
 */
configure({ asyncUtilTimeout: 5000 });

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
