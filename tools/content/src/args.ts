export interface StagePaths {
  rawDir: string;
  stageDir: string;
}

/** `--raw` and `--stage`. Anything else is a typo, not a quiet default. */
export function resolveStagePaths(argv: readonly string[], defaults: StagePaths): StagePaths {
  let rawDir = defaults.rawDir;
  let stageDir = defaults.stageDir;
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === undefined) throw new Error('unknown argument');
    if (arg === '--raw' || arg === '--stage') {
      const value = argv[index + 1];
      if (value === undefined || value.startsWith('--')) {
        throw new Error(`${arg} requires a path`);
      }
      if (arg === '--raw') rawDir = value;
      else stageDir = value;
      index += 1;
      continue;
    }
    throw new Error(`unknown argument: ${arg}`);
  }
  return { rawDir, stageDir };
}
