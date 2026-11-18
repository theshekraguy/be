/**
 * `pnpm tokens:contrast` — the real gate behind `04 §3.4` and `04 §3.6`.
 *
 * Exits 1 on any violation that is not a tracked known issue, so CI fails before a
 * low-contrast token ships. Known issues print loudly but do not block: fixing one
 * means changing a token, which is a founder decision (CLAUDE.md §12).
 */
import { pathToFileURL } from 'node:url';
import { CONTRAST_MATRIX } from './matrix.js';
import { contrastRatio } from './ratio.js';
import { DELTA_E, deltaE76, deltaE76Deuteranopia } from './perceptual.js';
import { dataviz } from '../colors.js';

export interface CheckRow {
  readonly name: string;
  readonly measured: number;
  readonly min: number;
  readonly unit: 'ratio' | 'deltaE';
  readonly ok: boolean;
  readonly expectFail: boolean;
  readonly knownIssue?: string | undefined;
  readonly note?: string | undefined;
}

export function evaluateMatrix(): CheckRow[] {
  return CONTRAST_MATRIX.map((p) => {
    const measured = Math.round(contrastRatio(p.fg, p.bg) * 100) / 100;
    const meets = measured >= p.min;
    return {
      name: p.name,
      measured,
      min: p.min,
      unit: 'ratio' as const,
      // A pair the doc marks as unusable must STAY unusable; if it starts passing,
      // someone changed a token and the doc is now wrong.
      ok: p.expectFail === true ? !meets : meets,
      expectFail: p.expectFail === true,
      knownIssue: p.knownIssue,
      note: p.note,
    };
  });
}

/**
 * Verifies the claim `04 §3.6` actually makes: that the categorical series are
 * perceptually distinct, including in deuteranopia. Measured as CIE Lab ΔE over
 * every pair, not just adjacent ones — a legend is read by comparing any two rows.
 */
export function evaluateDataviz(): CheckRow[] {
  const rows: CheckRow[] = [];
  const c = dataviz.categorical;

  for (let i = 0; i < c.length; i++) {
    for (let j = i + 1; j < c.length; j++) {
      const a = c[i];
      const b = c[j];
      if (a === undefined || b === undefined) continue;

      const normal = Math.round(deltaE76(a, b) * 10) / 10;
      const deut = Math.round(deltaE76Deuteranopia(a, b) * 10) / 10;

      rows.push({
        name: `dataviz ${i + 1}/${j + 1} ΔE`,
        measured: normal,
        min: DELTA_E.categoricalMin,
        unit: 'deltaE',
        ok: normal >= DELTA_E.categoricalMin,
        expectFail: false,
      });
      rows.push({
        name: `dataviz ${i + 1}/${j + 1} ΔE deuteranopia`,
        measured: deut,
        min: DELTA_E.deuteranopiaMin,
        unit: 'deltaE',
        ok: deut >= DELTA_E.deuteranopiaMin,
        expectFail: false,
      });
    }
  }
  return rows;
}

/** Sequential ramps must be monotonic in lightness or a heatmap misreads. */
export function evaluateSequential(): CheckRow[] {
  const ramp = dataviz.sequential;
  const rows: CheckRow[] = [];
  for (let i = 0; i < ramp.length - 1; i++) {
    const a = ramp[i];
    const b = ramp[i + 1];
    if (a === undefined || b === undefined) continue;
    const step = Math.round(deltaE76(a, b) * 10) / 10;
    rows.push({
      name: `sequential step ${i + 1}→${i + 2} ΔE`,
      measured: step,
      min: DELTA_E.categoricalMin,
      unit: 'deltaE',
      ok: step >= DELTA_E.categoricalMin,
      expectFail: false,
    });
  }
  return rows;
}

function format(r: CheckRow): string {
  return r.unit === 'ratio'
    ? `${String(r.measured).padStart(6)}:1`
    : `ΔE ${String(r.measured).padStart(5)}`;
}

function main(): void {
  const rows = [...evaluateMatrix(), ...evaluateDataviz(), ...evaluateSequential()];
  const blocking = rows.filter((r) => !r.ok && r.knownIssue === undefined);
  const known = rows.filter((r) => !r.ok && r.knownIssue !== undefined);

  const pad = Math.max(...rows.map((r) => r.name.length));
  for (const r of rows) {
    const mark = r.ok ? '✓' : r.knownIssue !== undefined ? '!' : '✗';
    const expect = r.expectFail ? `  (must stay below ${r.min})` : '';
    const issue = r.knownIssue !== undefined ? `  [${r.knownIssue}]` : '';
    console.log(
      `${mark} ${r.name.padEnd(pad)}  ${format(r)}  min ${r.min}${expect}${issue}${r.note ? `  — ${r.note}` : ''}`,
    );
  }

  console.log(`\n${rows.length - blocking.length - known.length}/${rows.length} assertions pass.`);

  if (known.length > 0) {
    console.log(
      `\n${known.length} tracked known issue(s): ${[...new Set(known.map((k) => k.knownIssue))].join(', ')}.` +
        `\nThese are open questions in docs/04-DESIGN-SYSTEM.md §11 — they need a token decision, not a code fix.`,
    );
  } else {
    console.log('\n0 tracked known issues.');
  }

  if (blocking.length > 0) {
    console.error(
      `\n${blocking.length} contrast violation(s). See docs/04-DESIGN-SYSTEM.md §3.4 and §3.6.`,
    );
    for (const b of blocking) console.error(`  - ${b.name}: ${format(b).trim()} (min ${b.min})`);
    process.exit(1);
  }
}

// `file://${argv}` never matches `import.meta.url` on Windows (backslashes, no
// drive slash). `pathToFileURL` is the same comparison on Linux and here.
const entry = process.argv[1];
if (entry !== undefined && import.meta.url === pathToFileURL(entry).href) main();
