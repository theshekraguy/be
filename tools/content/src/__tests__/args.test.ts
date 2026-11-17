import { describe, expect, it } from 'vitest';
import { resolveStagePaths } from '../args.js';

const defaults = { rawDir: 'raw', stageDir: 'stage' };

describe('resolveStagePaths', () => {
  it('uses the defaults when no flags are passed', () => {
    expect(resolveStagePaths([], defaults)).toEqual(defaults);
  });

  it('reads --raw and --stage', () => {
    expect(resolveStagePaths(['--raw', 'r', '--stage', 's'], defaults)).toEqual({
      rawDir: 'r',
      stageDir: 's',
    });
  });

  it('rejects a missing value, a flag used as a value, an unknown flag, and a hole', () => {
    expect(() => resolveStagePaths(['--raw'], defaults)).toThrow(/--raw requires a path/);
    expect(() => resolveStagePaths(['--stage', '--raw'], defaults)).toThrow(
      /--stage requires a path/,
    );
    expect(() => resolveStagePaths(['--nope'], defaults)).toThrow(/unknown argument: --nope/);
    const hole: string[] = [];
    hole[1] = '--raw';
    expect(() => resolveStagePaths(hole, defaults)).toThrow(/unknown argument/);
  });
});
