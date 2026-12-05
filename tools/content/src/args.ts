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

export interface EnrichArgs extends StagePaths {
  /** `--pilot <n>`: enrich a fixed sample of n words into `data/draft/pilot/`, then stop. */
  pilot: number | null;
  /** `--max-requests <n>`: model calls this run may make, retries included. */
  maxRequests: number;
  /** `--thinking`: turn Gemma 4's reasoning on (costs more of the free allowance). */
  thinking: boolean;
  /** `--no-json-mode`: do not ask for `response_format: json_object`. */
  jsonMode: boolean;
}

/**
 * `04-enrich-ai`'s flags, then `--raw`/`--stage` as every stage takes them. A bare `--`
 * (which some `pnpm run` versions pass through) is ignored.
 */
export function parseEnrichArgs(
  argv: readonly string[],
  defaults: StagePaths & { maxRequests: number },
): EnrichArgs {
  let pilot: number | null = null;
  let maxRequests = defaults.maxRequests;
  let thinking = false;
  let jsonMode = true;
  const rest: string[] = [];
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === undefined) throw new Error('unknown argument');
    if (arg === '--') continue;
    if (arg === '--thinking') thinking = true;
    else if (arg === '--no-json-mode') jsonMode = false;
    else if (arg === '--pilot' || arg === '--max-requests') {
      const value = argv[index + 1];
      const n = value === undefined ? Number.NaN : Number(value);
      if (!Number.isInteger(n) || n < 1) throw new Error(`${arg} requires a whole number ≥ 1`);
      if (arg === '--pilot') pilot = n;
      else maxRequests = n;
      index += 1;
    } else rest.push(arg);
  }
  return { ...resolveStagePaths(rest, defaults), pilot, maxRequests, thinking, jsonMode };
}
