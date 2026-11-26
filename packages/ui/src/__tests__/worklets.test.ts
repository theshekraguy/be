import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * A Reanimated worklet (`useAnimatedStyle(() => …)` and friends) runs on the UI thread
 * and cannot call a plain JS function such as `spaceAt`. Doing so crashes the app on a
 * device ("Tried to synchronously call a Remote Function"), while web, which runs no
 * worklets, renders fine — so neither the web QA pass nor jsdom catches it. Found on the
 * founder's phone on 2026-11-26 in `RiverProgress`.
 *
 * This scan flags any call inside a worklet body that is not a Reanimated helper or a
 * `Math` method. Hoist the value to a module constant instead.
 */
const WORKLET_HOOK =
  /use(?:AnimatedStyle|AnimatedProps|DerivedValue|AnimatedReaction)\(\s*\(\)\s*=>\s*\{/g;
const ALLOWED = new Set([
  'withSpring',
  'withTiming',
  'withRepeat',
  'withSequence',
  'withDelay',
  'withDecay',
  'interpolate',
  'interpolateColor',
  'cancelAnimation',
  'if',
  'return',
]);

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === '__tests__' ? [] : sourceFiles(path);
    return /\.tsx?$/.test(name) && !/\.stories\.tsx?$/.test(name) ? [path] : [];
  });
}

/** The `{ … }` body that starts at `from`, by brace counting. */
function bodyFrom(source: string, from: number): string {
  let depth = 1;
  let i = from;
  while (depth > 0 && i < source.length) {
    const ch = source[i];
    if (ch === '{') depth += 1;
    if (ch === '}') depth -= 1;
    i += 1;
  }
  return source.slice(from, i);
}

describe('worklets call no plain JS functions', () => {
  it('has no non-worklet call inside a Reanimated worklet body', () => {
    const root = join(import.meta.dirname, '..');
    const offenders: string[] = [];
    for (const file of sourceFiles(root)) {
      const source = readFileSync(file, 'utf8');
      for (const match of source.matchAll(WORKLET_HOOK)) {
        const body = bodyFrom(source, (match.index ?? 0) + match[0].length);
        // `Math.max(…)` is fine: the `.` before the name excludes method calls.
        for (const call of body.matchAll(/(?<![.\w])([A-Za-z_]\w*)\s*\(/g)) {
          const name = call[1] as string;
          if (!ALLOWED.has(name)) offenders.push(`${relative(root, file)}: ${name}()`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });
});
