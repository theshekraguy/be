import { describe, expect, it } from 'vitest';
import { parseEnrichArgs, resolveStagePaths } from '../args.js';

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

describe('parseEnrichArgs', () => {
  const d = { ...defaults, maxRequests: 350 };

  it('defaults: the full batch, the default cap, thinking off, JSON mode on', () => {
    expect(parseEnrichArgs([], d)).toEqual({
      ...defaults,
      pilot: null,
      maxRequests: 350,
      thinking: false,
      jsonMode: true,
    });
  });

  it('reads every flag, mixed with --stage, and ignores a bare --', () => {
    expect(
      parseEnrichArgs(
        [
          '--',
          '--pilot',
          '20',
          '--stage',
          's',
          '--max-requests',
          '40',
          '--thinking',
          '--no-json-mode',
        ],
        d,
      ),
    ).toEqual({
      rawDir: 'raw',
      stageDir: 's',
      pilot: 20,
      maxRequests: 40,
      thinking: true,
      jsonMode: false,
    });
  });

  it('rejects a missing, zero, negative or fractional number, and an unknown flag', () => {
    for (const bad of [
      ['--pilot'],
      ['--pilot', '0'],
      ['--max-requests', '-3'],
      ['--pilot', '2.5'],
      ['--pilot', 'x'],
    ]) {
      expect(() => parseEnrichArgs(bad, d)).toThrow(/requires a whole number/);
    }
    expect(() => parseEnrichArgs(['--pilots', '2'], d)).toThrow(/unknown argument: --pilots/);
    const hole: string[] = [];
    hole[1] = '--thinking';
    expect(() => parseEnrichArgs(hole, d)).toThrow(/unknown argument/);
  });
});
