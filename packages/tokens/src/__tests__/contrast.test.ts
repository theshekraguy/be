import { describe, expect, it } from 'vitest';
import { contrastRatio, relativeLuminance, parseHex } from '../contrast/ratio.js';
import { evaluateMatrix, evaluateDataviz, evaluateSequential } from '../contrast/check.js';
import {
  deltaE76,
  deltaE76Deuteranopia,
  simulateDeuteranopia,
  hexToLab,
} from '../contrast/perceptual.js';
import { dataviz, palette, semantic } from '../colors.js';
import { fontFamily, typography } from '../typography.js';
import { BANGLA_FAMILIES, FONT_FACES, MOBILE_FAMILIES, allFaces, fontFace } from '../fontFaces.js';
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
   * Locks in the MEASURED ratio for each pair `04 §3.4` tabulates, so a token
   * change cannot move one silently. `measured` is the gate's rounding
   * (`Math.round(ratio * 100) / 100`).
   */
  const cases: ReadonlyArray<{
    name: string;
    fg: string;
    bg: string;
    measured: number;
  }> = [
    {
      name: 'silver.900 on silver.0',
      fg: palette.silver[900],
      bg: palette.silver[0],
      measured: 17.02,
    },
    {
      name: 'silver.600 on silver.0',
      fg: palette.silver[600],
      bg: palette.silver[0],
      measured: 5.53,
    },
    { name: 'white on teal.600', fg: palette.silver[0], bg: palette.teal[600], measured: 4.78 },
    {
      name: 'white on teal.500',
      fg: palette.silver[0],
      bg: palette.teal[500],
      measured: 2.64,
    },
    {
      name: 'teal.700 on silver.0',
      fg: palette.teal[700],
      bg: palette.silver[0],
      measured: 7.38,
    },
    { name: 'white on gold.500', fg: palette.silver[0], bg: palette.gold[500], measured: 1.79 },
    {
      name: 'white on korai.600',
      fg: palette.silver[0],
      bg: palette.korai[600],
      measured: 5.95,
    },
    {
      name: 'silver.900 on gold.500',
      fg: palette.silver[900],
      bg: palette.gold[500],
      measured: 9.48,
    },
    {
      name: 'white on kelp.500',
      fg: palette.silver[0],
      bg: palette.kelp[500],
      measured: 2.84,
    },
    {
      name: 'white on kelp.600',
      fg: palette.silver[0],
      bg: palette.kelp[600],
      measured: 4.43,
    },
    {
      name: 'white on kelp.700',
      fg: palette.silver[0],
      bg: palette.kelp[700],
      measured: 6.89,
    },
    {
      name: 'white on success/fill, light',
      fg: palette.silver[0],
      bg: semantic.light['success/fill'],
      measured: 6.89,
    },
    {
      name: 'text/tertiary on silver.0',
      fg: semantic.light['text/tertiary'],
      bg: palette.silver[0],
      measured: 5.53,
    },
    {
      name: 'focus/ring on page, light',
      fg: semantic.light['focus/ring'],
      bg: semantic.light['bg/page'],
      measured: 4.56,
    },
    {
      name: '#EAF2F5 on meghna.900',
      fg: semantic.dark['text/primary'],
      bg: semantic.dark['bg/page'],
      measured: 16.6,
    },
    {
      name: '#A6BCC8 on meghna.900',
      fg: semantic.dark['text/secondary'],
      bg: semantic.dark['bg/page'],
      measured: 9.54,
    },
    {
      name: 'teal.300 on meghna.800',
      fg: palette.teal[300],
      bg: semantic.dark['bg/surface'],
      measured: 9.48,
    },
    {
      name: 'hairline vs surface, light',
      fg: semantic.light['border/hairline'],
      bg: semantic.light['bg/surface'],
      measured: 1.28,
    },
    {
      name: 'hairline vs surface, dark',
      fg: semantic.dark['border/hairline'],
      bg: semantic.dark['bg/surface'],
      measured: 1.27,
    },
  ];

  for (const c of cases) {
    it(`${c.name} is ${c.measured}:1`, () => {
      expect(contrastRatio(c.fg, c.bg)).toBeCloseTo(c.measured, 1);
    });
  }

  it('applies the decided light-theme steps (DSQ2, DSQ3, DSQ4, DSQ5)', () => {
    expect(semantic.light['text/tertiary']).toBe(palette.silver[600]);
    expect(semantic.light['focus/ring']).toBe(palette.teal[600]);
    expect(semantic.light['success/fill']).toBe(palette.kelp[700]);
    expect(dataviz.categorical[7]).toBe(palette.korai[500]);
    // Secondary text and the dark theme stay where they were.
    expect(semantic.light['text/secondary']).toBe(palette.silver[600]);
    expect(semantic.dark['text/tertiary']).toBe('#7D95A3');
    expect(semantic.dark['focus/ring']).toBe(palette.teal[300]);
    expect(semantic.dark['success/fill']).toBe(palette.kelp[400]);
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
    const blocking = evaluateMatrix().filter((r) => !r.ok);
    expect(blocking.map((f) => `${f.name}: ${f.measured}:1 (min ${f.min})`)).toEqual([]);
  });

  it('keeps every dataviz pair perceptually distinct, normal and deuteranopic', () => {
    const blocking = evaluateDataviz().filter((r) => !r.ok);
    expect(blocking.map((f) => `${f.name}: ΔE ${f.measured} (min ${f.min})`)).toEqual([]);
  });

  it('keeps the sequential ramp monotonic enough to read as a ramp', () => {
    expect(evaluateSequential().filter((r) => !r.ok)).toEqual([]);
  });

  it('sets no knownIssue', () => {
    // The field and its printing in check.ts stay for the next one. No row sets one.
    const known = [...evaluateMatrix(), ...evaluateDataviz(), ...evaluateSequential()].filter(
      (r) => r.knownIssue !== undefined,
    );
    expect(known).toEqual([]);
  });

  it('keeps the hairline visible and quieter than a meaningful border (DSQ1)', () => {
    for (const theme of ['light', 'dark'] as const) {
      const surface = semantic[theme]['bg/surface'];
      const hairline = contrastRatio(semantic[theme]['border/hairline'], surface);
      const strong = contrastRatio(semantic[theme]['border/strong'], surface);
      expect(hairline, theme).toBeGreaterThan(1);
      expect(hairline, theme).toBeLessThan(strong);
    }
  });

  it('offers no text token that fails AA', () => {
    // A guard against someone adding a `text/*` token without a matrix row.
    for (const theme of ['light', 'dark'] as const) {
      const bg = semantic[theme]['bg/surface'];
      for (const [token, value] of Object.entries(semantic[theme])) {
        if (!token.startsWith('text/')) continue;
        if (token === 'text/on-brand' || token === 'text/on-gold') continue; // measured against their own fill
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
    expect(bangla.fontFamily).toBe(fontFace(fontFamily.uiBangla, 400));
    expect(latin.fontFamily).toBe(fontFace(fontFamily.uiLatin, 400));
  });

  it('never resolves a Bangla run to a Latin family (04 §4.1)', () => {
    // Asserted by PREFIX, not set membership: a face name now carries its weight
    // suffix, so `has('Inter_400Regular')` would be false for every input and the
    // test would pass while Bangla rendered in Inter.
    for (const token of Object.keys(typography) as Array<keyof typeof typography>) {
      // Latin-only styles (IPA, hero numbers) legitimately keep their own face.
      if (typography[token].lineHeightBn === null) continue;
      const face = textStyle(token, 'bangla').fontFamily;
      const family = face.slice(0, face.lastIndexOf('_'));
      expect(BANGLA_FAMILIES, `${token} resolved to ${face}`).toContain(family);
    }
  });

  it('marks changing numbers as tabular so digits do not jitter', () => {
    expect(textStyle('num-hero').fontVariant).toEqual(['tabular-nums']);
    expect(textStyle('num-stat').fontVariant).toEqual(['tabular-nums']);
    expect(textStyle('body-m').fontVariant).toBeUndefined();
  });

  it('uses the IPA face for phonetics, in both scripts', () => {
    expect(textStyle('ipa', 'latin').fontFamily).toBe(fontFace(fontFamily.ipa, 400));
    expect(textStyle('ipa', 'bangla').fontFamily).toBe(fontFace(fontFamily.ipa, 400));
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

describe('font faces (04 §4.1)', () => {
  it('resolves a family and weight to the asset name @expo-google-fonts ships', () => {
    expect(fontFace(fontFamily.uiLatin, 600)).toBe('Inter_600SemiBold');
    expect(fontFace(fontFamily.displayBangla, 700)).toBe('BalooDa2_700Bold');
    expect(fontFace(fontFamily.readBangla, 400)).toBe('NotoSerifBengali_400Regular');
  });

  it('emits a face, never a bare family, so Android cannot fake a weight', () => {
    for (const token of Object.keys(typography) as Array<keyof typeof typography>) {
      for (const script of ['latin', 'bangla'] as const) {
        expect(textStyle(token, script).fontFamily, token).toMatch(
          /^[A-Za-z0-9]+_(400Regular|500Medium|600SemiBold|700Bold)$/,
        );
      }
    }
  });

  it('declares every face the type scale actually asks for', () => {
    // The real guard: if a token asks for Baloo 500 and we ship only 600/700, the
    // fallback hides it. This asserts no token needs a fallback at all.
    const shipped = new Set(allFaces(Object.keys(FONT_FACES) as never));
    for (const token of Object.keys(typography) as Array<keyof typeof typography>) {
      for (const script of ['latin', 'bangla'] as const) {
        const style = textStyle(token, script);
        const want = `${style.fontFamily.slice(0, style.fontFamily.lastIndexOf('_'))}_${
          { 400: '400Regular', 500: '500Medium', 600: '600SemiBold', 700: '700Bold' }[
            style.fontWeight as '400' | '500' | '600' | '700'
          ]
        }`;
        expect(shipped, `${token}/${script} wants ${want}`).toContain(want);
        expect(style.fontFamily, `${token}/${script} fell back`).toBe(want);
      }
    }
  });

  it('falls back to a heavier face rather than to another family', () => {
    // Baloo ships 600/700 only (`04 §4.1`). A 400 request must stay in Baloo.
    expect(fontFace(fontFamily.displayLatin, 400)).toBe('Baloo2_600SemiBold');
    // And a request above everything shipped takes the heaviest, not a Latin face.
    expect(fontFace(fontFamily.readBangla, 700)).toBe('NotoSerifBengali_400Regular');
  });

  it('keeps the admin-only mono face out of the mobile bundle (04 §4.1)', () => {
    expect(MOBILE_FAMILIES).not.toContain(fontFamily.mono);
    expect(allFaces()).not.toContain('JetBrainsMono_400Regular');
    // 15 faces: Baloo2 2, BalooDa2 2, Inter 4, HindSiliguri 4, SourceSerif4 1,
    // NotoSerifBengali 1, CharisSIL 1. Hardcoded as a bundle-size tripwire — the
    // APK budget is 45 MB (`04 §7.1`) and Bangla faces cannot be subset.
    expect(allFaces().length).toBe(15);
  });
});
