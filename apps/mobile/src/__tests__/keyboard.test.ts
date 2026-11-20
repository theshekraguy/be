import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { ANSWER_SCROLL_TAPS } from '../exercise/keyboard';

/** Screens that hold an answer field and a submit control in one scroll. */
const SCREENS = [
  'app/review/session.tsx',
  'app/mistakes/retry.tsx',
  'app/placement.tsx',
  'app/account.tsx',
] as const;

describe('answer scrolls', () => {
  it('lets the submit tap through while the keyboard is open', () => {
    expect(ANSWER_SCROLL_TAPS).toBe('handled');
    const root = join(dirname(fileURLToPath(import.meta.url)), '../..');
    for (const screen of SCREENS) {
      const source = readFileSync(join(root, screen), 'utf8');
      expect(source, screen).toContain('keyboardShouldPersistTaps={ANSWER_SCROLL_TAPS}');
    }
  });

  it('the lesson gets it from the Flow shell, which owns the lesson scroll (04 §6.9)', () => {
    const root = join(dirname(fileURLToPath(import.meta.url)), '../../../..');
    const shell = readFileSync(join(root, 'packages/ui/src/learning/ExerciseShell.tsx'), 'utf8');
    expect(shell).toContain(`keyboardShouldPersistTaps="${ANSWER_SCROLL_TAPS}"`);
    const lesson = readFileSync(
      join(dirname(fileURLToPath(import.meta.url)), '../../app/lesson/[id].tsx'),
      'utf8',
    );
    expect(lesson).toContain('<ExerciseShell');
  });
});
