import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

/**
 * Tests that the dependency rule is ACTUALLY ENFORCED — CLAUDE.md §3.1 calls it
 * "lint-enforced", and this is what makes that claim true rather than aspirational.
 *
 * It exists because the rule silently stopped working. The config used
 * `eslint-plugin-boundaries`' v5 API (`boundaries/element-types` with `rules`), which
 * still LOADS under the installed v7 and prints only a deprecation warning — while
 * matching nothing. A deliberate ring-0 → ring-3 import was reported as clean. Two
 * further holes turned up while fixing it:
 *
 *   1. pnpm symlinks workspace packages into `node_modules`, so `@boro/db` resolves
 *      as an EXTERNAL module and is skipped unless `checkAllOrigins` is set.
 *   2. The rule classifies by resolving the import, so a RELATIVE path into a sibling
 *      package (`../../db/src/index.js`) resolves to the same file but is not caught.
 *      Closed with targeted `no-restricted-imports` patterns.
 *
 * A lint rule that passes everything is worse than no rule, because the documentation
 * claims the architecture is protected. So the enforcement is tested, not assumed.
 */

const ROOT = resolve(import.meta.dirname, '..', '..');
const SCRATCH = 'src/__arch_probe__.ts';

/**
 * The root's own ESLint, run with this Node — the same binary `pnpm exec eslint`
 * resolves from the root, without going through `pnpm`.
 *
 * Spawning `pnpm` directly fails on Windows with `ENOENT`: there it is a `.cmd` shim,
 * which `execFileSync` cannot launch without a shell, so every probe errored before
 * ESLint ran. Going through a shell instead would mean quoting the probe paths.
 */
const ESLINT_BIN = join(ROOT, 'node_modules', 'eslint', 'bin', 'eslint.js');

function eslintFromRoot(args: readonly string[], stdio?: 'pipe-stderr'): string {
  return execFileSync(process.execPath, [ESLINT_BIN, ...args], {
    cwd: ROOT,
    encoding: 'utf8',
    ...(stdio === 'pipe-stderr' ? { stdio: ['ignore', 'pipe', 'pipe'] as const } : {}),
  });
}

interface Probe {
  /** Repo-relative path the probe file is written to. */
  readonly from: string;
  readonly importSpecifier: string;
  readonly expect: 'blocked' | 'allowed';
  readonly why: string;
}

const RING_RULES = ['boundaries/dependencies', 'no-restricted-imports'] as const;

const PROBES: readonly Probe[] = [
  // ── outward imports must be blocked, in BOTH import spellings ────────────────
  {
    from: `packages/tokens/${SCRATCH}`,
    importSpecifier: '@boro/db',
    expect: 'blocked',
    why: 'ring 0 may not reach ring 3',
  },
  {
    from: `packages/tokens/${SCRATCH}`,
    importSpecifier: '../../db/src/index.js',
    expect: 'blocked',
    why: 'the same violation spelled as a relative path',
  },
  {
    from: `packages/tokens/${SCRATCH}`,
    importSpecifier: '@boro/learning-engine',
    expect: 'blocked',
    why: 'ring 0 may not reach ring 1',
  },
  {
    from: `packages/schemas/${SCRATCH}`,
    importSpecifier: '@boro/learning-engine',
    expect: 'blocked',
    why: 'ring 0 may not reach ring 1',
  },
  {
    from: `packages/learning-engine/${SCRATCH}`,
    importSpecifier: '@boro/db',
    expect: 'blocked',
    why: 'the domain is pure: no database',
  },
  {
    from: `packages/learning-engine/${SCRATCH}`,
    importSpecifier: '../../db/src/index.js',
    expect: 'blocked',
    why: 'relative path out of the domain',
  },
  {
    from: `packages/learning-engine/${SCRATCH}`,
    importSpecifier: '../../ui/src/index.js',
    expect: 'blocked',
    why: 'the domain may not reach delivery',
  },
  {
    from: `packages/db/${SCRATCH}`,
    importSpecifier: '@boro/api',
    expect: 'blocked',
    why: 'packages/* may NEVER import apps/*',
  },
  {
    from: `packages/db/${SCRATCH}`,
    importSpecifier: '../../../apps/api/src/main.js',
    expect: 'blocked',
    why: 'the same, as a relative path',
  },

  // ── the domain is pure (CLAUDE.md §3.2) ─────────────────────────────────────
  {
    from: `packages/learning-engine/${SCRATCH}`,
    importSpecifier: 'drizzle-orm',
    expect: 'blocked',
    why: 'no database client in the engine',
  },
  {
    from: `packages/learning-engine/${SCRATCH}`,
    importSpecifier: '@nestjs/common',
    expect: 'blocked',
    why: 'no framework in the engine',
  },
  {
    from: `packages/learning-engine/${SCRATCH}`,
    importSpecifier: 'react-native',
    expect: 'blocked',
    why: 'no UI framework in the engine',
  },

  // ── inward imports must be allowed ──────────────────────────────────────────
  {
    from: `apps/api/${SCRATCH}`,
    importSpecifier: '@boro/db',
    expect: 'allowed',
    why: 'delivery may use an adapter',
  },
  {
    from: `apps/api/${SCRATCH}`,
    importSpecifier: '@boro/learning-engine',
    expect: 'allowed',
    why: 'delivery may use the domain',
  },
  {
    from: `apps/api/${SCRATCH}`,
    importSpecifier: '@boro/schemas',
    expect: 'allowed',
    why: 'everything may use the contracts',
  },
  {
    from: `packages/db/${SCRATCH}`,
    importSpecifier: '@boro/schemas',
    expect: 'allowed',
    why: 'an adapter may use the contracts',
  },

  // ── intra-package imports must never be caught ──────────────────────────────
  {
    from: `packages/db/${SCRATCH}`,
    importSpecifier: './client.js',
    expect: 'allowed',
    why: 'same directory',
  },
  {
    from: 'packages/db/src/schema/__arch_probe__.ts',
    importSpecifier: '../client.js',
    expect: 'allowed',
    why: 'one level up, same package',
  },
  {
    from: 'packages/learning-engine/src/scoring/__tests__/__arch_probe__.ts',
    importSpecifier: '../../constants.js',
    expect: 'allowed',
    why: 'two levels up from a co-located test, same package',
  },
  {
    from: 'packages/learning-engine/src/srs/__arch_probe__.ts',
    importSpecifier: '../rng.js',
    expect: 'allowed',
    why: 'sibling directory, same package',
  },
];

const written = new Set<string>();

interface EslintMessage {
  readonly ruleId: string | null;
  readonly message: string;
}
interface EslintResult {
  readonly filePath: string;
  readonly messages: readonly EslintMessage[];
}

/**
 * Runs ESLint as a SUBPROCESS from the repo root, rather than through its Node API.
 *
 * The API route resolves plugins from whichever `node_modules` the importing package
 * has, and under pnpm's isolated layout `tools/architecture` gets its own ESLint copy
 * with no `eslint-plugin-boundaries` — so every probe came back clean and the test
 * proved nothing. A subprocess from the root runs exactly what `pnpm lint` and CI run.
 */
function lintFromRoot(absPath: string): readonly EslintResult[] {
  try {
    // A lint error exits non-zero, which is the normal case here.
    const out = eslintFromRoot(['--format', 'json', absPath], 'pipe-stderr');
    return JSON.parse(out) as EslintResult[];
  } catch (err: unknown) {
    const stdout = (err as { stdout?: string }).stdout ?? '';
    const json = stdout.slice(stdout.indexOf('['));
    if (json.startsWith('[')) return JSON.parse(json) as EslintResult[];
    throw new Error(`eslint did not return JSON: ${(err as Error).message}\n${stdout}`);
  }
}

function violationsFor(probe: Probe): string[] {
  const abs = join(ROOT, probe.from);
  mkdirSync(dirname(abs), { recursive: true });
  writeFileSync(abs, `import * as x from '${probe.importSpecifier}';\nexport const y = x;\n`);
  written.add(abs);

  return lintFromRoot(abs)
    .flatMap((r) => r.messages)
    .filter((m) => m.ruleId !== null && (RING_RULES as readonly string[]).includes(m.ruleId))
    .map((m) => m.ruleId as string);
}

/**
 * Probe files are removed before the suite as well as after it. `afterAll` only
 * knows about files THIS run wrote, so a run killed partway through leaves one
 * behind — and a stale `__arch_probe__.ts` importing `@boro/db` then breaks
 * `pnpm build` in an unrelated package, which is a confusing way to find out.
 */
function removeProbes(): void {
  for (const probe of PROBES) rmSync(join(ROOT, probe.from), { force: true });
  for (const f of written) rmSync(f, { force: true });
}

beforeAll(removeProbes);
afterAll(removeProbes);

describe('the ring dependency rule is enforced, not merely configured', () => {
  for (const probe of PROBES) {
    const verb = probe.expect === 'blocked' ? 'rejects' : 'permits';
    it(`${verb} ${probe.from.split('/').slice(0, 2).join('/')} -> ${probe.importSpecifier} (${probe.why})`, () => {
      const hits = violationsFor(probe);
      if (probe.expect === 'blocked') {
        expect(
          hits,
          `expected a ring violation but lint was clean — ${probe.why}`,
        ).not.toHaveLength(0);
      } else {
        expect(hits, `expected no ring violation — ${probe.why}`).toHaveLength(0);
      }
    });
  }
});

describe('the boundaries plugin is wired to its current API', () => {
  let config: Record<string, unknown>;

  beforeAll(() => {
    const out = eslintFromRoot(['--print-config', join(ROOT, 'packages/db/src/index.ts')]);
    config = JSON.parse(out.slice(out.indexOf('{'))) as Record<string, unknown>;
  });

  it('uses `boundaries/dependencies`, not the deprecated `boundaries/element-types`', () => {
    // The v5 rule name still loads under v7 and matches NOTHING, which is how the
    // enforcement went missing in the first place.
    const rules = config.rules as Record<string, unknown>;
    expect(Object.keys(rules)).toContain('boundaries/dependencies');
    expect(Object.keys(rules)).not.toContain('boundaries/element-types');
  });

  it('sets checkAllOrigins, without which pnpm workspace imports are skipped', () => {
    const rules = config.rules as Record<string, [number, { checkAllOrigins?: boolean }]>;
    expect(rules['boundaries/dependencies']?.[1]?.checkAllOrigins).toBe(true);
  });

  it('classifies every workspace package, so a new one is not silently unprotected', () => {
    const settings = config.settings as { 'boundaries/elements'?: { pattern: string }[] };
    const patterns = (settings['boundaries/elements'] ?? []).map((e) => e.pattern);
    for (const pkg of [
      'packages/tokens',
      'packages/schemas',
      'packages/learning-engine',
      'packages/db',
      'packages/api-client',
      'packages/analytics',
      'packages/identity',
      'packages/speech',
      'packages/config',
      'packages/content-kit',
      'packages/ui',
      'packages/forest-scene',
      'packages/i18n',
      'packages/testing',
      'apps/api',
      'apps/admin',
      'apps/mobile',
    ]) {
      expect(patterns, `${pkg} has no element classification`).toContain(`${pkg}/**`);
    }
  });
});
