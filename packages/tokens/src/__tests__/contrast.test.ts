import { describe, expect, it } from 'vitest';
import { contrastRatio, relativeLuminance, parseHex } from '../contrast/ratio.js';
import { evaluateMatrix, evaluateDataviz, evaluateSequential } from '../contrast/check.js';
import {
  deltaE76,
  deltaE76Deuteranopia,
  simulateDeuteranopia,
  hexToLab,
} from '../contrast/perceptual.js';
import { palette, semantic } from '../colors.js';
import { fontFamily, typography } from '../typography.js';
import { resolveTheme, textStyle } from '../exporters/native.js';

describe('contrast primitives', () => {
  it('is 21:1 for black on white and symmetric', () => {
    expect(contrastRatio('#000000', '#FFFFFF')).toBeCloseTo(21, 5);
    expect(contrastRatio('#FFFFFF', '#000000')).toBeCloseTo(21, 5);
  });

  it('is 1:1 for a colour against itself', () => {
    expect(contrastRatio(palette.teal[600], palette.teal[600])).toBeCloseTo(1, 10);
  });

  it('accepts 3-digit hex and rejects nonsense', () => {
    expect(parseHex('#fff')).toEqual([255, 255, 255]);
    expect(() => parseHex('#ggg')).toThrow();
    expect(() => parseHex('not-a-colour')).toThrow();
  });

  it('reproduces the luminance endpoints', () => {
    expect(relativeLuminance('#FFFFFF')).toBeCloseTo(1, 10);
    expect(relativeLuminance('#000000')).toBeCloseTo(0, 10);
  });
});

describe('the figures asserted in 04 §3.4', () => {
  /**
   * Locks in the MEASURED ratio for each pair the doc tabulates, so a token change
   * cannot move one silently. Where `doc` differs from `measured`, the doc's
   * hand-computed figure is wrong — see `04 §11.1` (DSQ1–DSQ5), which records each
   * discrepancy and is the thing that has to be answered, not this test.
   */
  const cases: ReadonlyArray<{
    name: string;
    fg: string;
    bg: string;
    measured: number;
    doc?: number;
  }> = [
    {
      name: 'silver.900 on silver.0',
      fg: palette.silver[900],
      bg: palette.silver[0],
      measured: 17.02,
      doc: 16.9,
    },
    { name: 'white on teal.600', fg: palette.silver[0], bg: palette.teal[600], measured: 4.78 },
    {
      name: 'white on teal.500',
      fg: palette.silver[0],
      bg: palette.teal[500],
      measured: 2.64,
      doc: 2.9,
    },
    {
      name: 'teal.700 on silver.0',
      fg: palette.teal[700],
      bg: palette.silver[0],
      measured: 7.38,
      doc: 7.0,
    },
    { name: 'white on gold.500', fg: palette.silver[0], bg: palette.gold[500], measured: 1.8 },
    {
      name: 'white on korai.600',
      fg: palette.silver[0],
      bg: palette.korai[600],
      measured: 5.95,
      doc: 5.9,
    },
    // Doc figures that do not hold. Verdict unchanged, number wrong:
    {
      name: 'silver.900 on gold.500',
      fg: palette.silver[900],
      bg: palette.gold[500],
      measured: 9.48,
      doc: 11.7,
    },
    {
      name: 'white on kelp.500',
      fg: palette.silver[0],
      bg: palette.kelp[500],
      measured: 2.84,
      doc: 3.2,
    },
    // Doc figure wrong AND the verdict with it — DSQ4, the one that matters:
    {
      name: 'white on kelp.600',
      fg: palette.silver[0],
      bg: palette.kelp[600],
      measured: 4.43,
      doc: 5.0,
    },
  ];

  for (const c of cases) {
    const suffix = c.doc === undefined ? '' : ` (04 §3.4 says ${c.doc}:1 — see DSQ in 04 §11.1)`;
    it(`${c.name} is ${c.measured}:1${suffix}`, () => {
      expect(contrastRatio(c.fg, c.bg)).toBeCloseTo(c.measured, 1);
    });
  }

  it('confirms kelp.700 as the white-text-safe success step DSQ4 could move to', () => {
    expect(contrastRatio(palette.silver[0], palette.kelp[700])).toBeGreaterThanOrEqual(4.5);
  });
});

describe('perceptual distance', () => {
  it('is zero for a colour against itself, in both normal and deuteranopic vision', () => {
    expect(deltaE76(palette.teal[600], palette.teal[600])).toBeCloseTo(0, 6);
    expect(deltaE76Deuteranopia(palette.gold[500], palette.gold[500])).toBeCloseTo(0, 6);
  });

  it.each(['#000000', '#808080', '#C0C0C0', '#FFFFFF'])(
    'leaves the true neutral %s exactly unchanged',
    (grey) => {
      // A colour on the achromatic axis has nothing for the missing cone to carry,
      // so an invariant grey is the check that the forward and inverse LMS
      // matrices really are inverses of each other.
      expect(deltaE76(grey, simulateDeuteranopia(grey))).toBeCloseTo(0, 4);
    },
  );

  it('does shift the silver ramp, because it is cool-tinted by design', () => {
    // `04 §3.1`: the neutrals are "cool-tinted greys (not pure grey)". That tint is
    // carried partly by the green channel, so it is exactly what a deuteranope
    // loses. Worth knowing before using silver steps to encode anything.
    expect(
      deltaE76(palette.silver[500], simulateDeuteranopia(palette.silver[500])),
    ).toBeGreaterThan(5);
  });

  it('collapses red and green toward each other for a deuteranope', () => {
    const normal = deltaE76(palette.korai[500], palette.kelp[500]);
    const deut = deltaE76Deuteranopia(palette.korai[500], palette.kelp[500]);
    expect(deut).toBeLessThan(normal);
  });

  it('reports lightness on the 0..100 Lab scale', () => {
    expect(hexToLab('#FFFFFF')[0]).toBeCloseTo(100, 1);
    expect(hexToLab('#000000')[0]).toBeCloseTo(0, 1);
  });
});

describe('the contrast gate', () => {
  it('has no untracked failure in the matrix', () => {
    const blocking = evaluateMatrix().filter((r) => !r.ok && r.knownIssue === undefined);
    expect(blocking.map((f) => `${f.name}: ${f.measured}:1 (min ${f.min})`)).toEqual([]);
  });

  it('keeps every dataviz pair perceptually distinct, normal and deuteranopic', () => {
    const blocking = evaluateDataviz().filter((r) => !r.ok && r.knownIssue === undefined);
    expect(blocking.map((f) => `${f.name}: ΔE ${f.measured} (min ${f.min})`)).toEqual([]);
  });

  it('keeps the sequential ramp monotonic enough to read as a ramp', () => {
    expect(evaluateSequential().filter((r) => !r.ok)).toEqual([]);
  });

  it('still reports the known issues rather than dropping them', () => {
    // If a token change fixes one of DSQ1–DSQ5, this test fails and prompts the
    // doc correction — a silently-passing known issue is how a doc goes stale.
    const known = [...evaluateMatrix(), ...evaluateDataviz()].filter(
      (r) => r.knownIssue !== undefined,
    );
    expect(known.length).toBeGreaterThan(0);
    for (const k of known) {
      expect(k.ok, `${k.knownIssue} (${k.name}) now passes — correct 04 §3.4 and §11.1`).toBe(
        false,
      );
    }
  });

  it('offers no text token that fails AA except the tracked one', () => {
    // A guard against someone adding a `text/*` token without a matrix row.
    const tracked = new Set(['text/tertiary']); // DSQ3
    for (const theme of ['light', 'dark'] as const) {
      const bg = semantic[theme]['bg/surface'];
      for (const [token, value] of Object.entries(semantic[theme])) {
        if (!token.startsWith('text/')) continue;
        if (token === 'text/on-brand' || token === 'text/on-gold') continue; // measured against their own fill
        if (theme === 'light' && tracked.has(token)) continue;
        expect(contrastRatio(value, bg), `${theme} ${token}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });
});

describe('type scale', () => {
  it('gives every bilingual style a taller Bangla line height', () => {
    for (const [token, style] of Object.entries(typography)) {
      if (style.lineHeightBn === null) continue;
      expect(style.lineHeightBn, token).toBeGreaterThan(style.lineHeight);
    }
  });

  it('leaves Bangla line height null only on Latin-only styles', () => {
    const latinOnly = Object.entries(typography)
      .filter(([, s]) => s.lineHeightBn === null)
      .map(([k]) => k);
    expect(latinOnly.sort()).toEqual(['ipa', 'num-hero', 'num-stat']);
  });

  it('keeps the exercise prompt at body-l or larger', () => {
    expect(typography['body-l'].fontSize).toBeGreaterThanOrEqual(17);
  });
});

describe('the native exporter', () => {
  it('gives a Bangla run the taller line height and the Bangla family', () => {
    const latin = textStyle('body-l', 'latin');
    const bangla = textStyle('body-l', 'bangla');
    expect(bangla.lineHeight).toBeGreaterThan(latin.lineHeight);
    expect(bangla.fontFamily).toBe(fontFamily.uiBangla);
    expect(latin.fontFamily).toBe(fontFamily.uiLatin);
  });

  it('never resolves a Bangla run to a Latin family (04 §4.1)', () => {
    const latinFaces = new Set<string>([
      fontFamily.uiLatin,
      fontFamily.displayLatin,
      fontFamily.readLatin,
    ]);
    for (const token of Object.keys(typography) as Array<keyof typeof typography>) {
      // Latin-only styles (IPA, hero numbers) legitimately keep their own face.
      if (typography[token].lineHeightBn === null) continue;
      expect(latinFaces.has(textStyle(token, 'bangla').fontFamily), token).toBe(false);
    }
  });

  it('marks changing numbers as tabular so digits do not jitter', () => {
    expect(textStyle('num-hero').fontVariant).toEqual(['tabular-nums']);
    expect(textStyle('num-stat').fontVariant).toEqual(['tabular-nums']);
    expect(textStyle('body-m').fontVariant).toBeUndefined();
  });

  it('uses the IPA face for phonetics, in both scripts', () => {
    expect(textStyle('ipa', 'latin').fontFamily).toBe(fontFamily.ipa);
    expect(textStyle('ipa', 'bangla').fontFamily).toBe(fontFamily.ipa);
  });

  it('resolves both themes to a full set of string values', () => {
    for (const theme of ['light', 'dark'] as const) {
      const resolved = resolveTheme(theme);
      expect(Object.keys(resolved).length).toBe(Object.keys(semantic[theme]).length);
      for (const [k, v] of Object.entries(resolved)) {
        expect(typeof v, k).toBe('string');
        expect(v.length, k).toBeGreaterThan(0);
      }
    }
  });
});
