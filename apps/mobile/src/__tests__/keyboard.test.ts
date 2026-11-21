import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { ANSWER_SCROLL_TAPS } from '../exercise/keyboard';

/** Screens that still own their own scroll with an answer field (not Flow). */
const SCROLL_SCREENS = ['app/account.tsx', 'app/placement.tsx'] as const;

/** Flow screens whose answer scroll lives in `ExerciseShell` (`04 §6.9`). */
const FLOW_SCREENS = [
  'app/lesson/[id].tsx',
  'app/review/session.tsx',
  'app/mistakes/retry.tsx',
  'app/placement.tsx',
] as const;

describe('answer scrolls', () => {
  it('lets the submit tap through while the keyboard is open', () => {
    expect(ANSWER_SCROLL_TAPS).toBe('handled');
    const root = join(dirname(fileURLToPath(import.meta.url)), '../..');
    for (const screen of SCROLL_SCREENS) {
      const source = readFileSync(join(root, screen), 'utf8');
      expect(source, screen).toContain('keyboardShouldPersistTaps={ANSWER_SCROLL_TAPS}');
    }
  });

  it('Flow screens get it from ExerciseShell, which owns the lesson scroll (04 §6.9)', () => {
    const root = join(dirname(fileURLToPath(import.meta.url)), '../../../..');
    const shell = readFileSync(join(root, 'packages/ui/src/learning/ExerciseShell.tsx'), 'utf8');
    expect(shell).toContain(`keyboardShouldPersistTaps="${ANSWER_SCROLL_TAPS}"`);
    const mobileRoot = join(dirname(fileURLToPath(import.meta.url)), '../..');
    for (const screen of FLOW_SCREENS) {
      const source = readFileSync(join(mobileRoot, screen), 'utf8');
      expect(source, screen).toContain('<ExerciseShell');
    }
  });
});
