import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { Blob, Buffer as HbBuffer, Face, Font, shape } from 'harfbuzzjs';
import { BANGLA_FAMILIES, fontFace } from '@boro/tokens';

/**
 * Bangla shaping, against the font files the app actually bundles.
 *
 * `11 §8.3` makes a Bangla conjunct golden-image test a release blocker, and that
 * test needs a device: it compares rendered pixels on each target OS version. This
 * is the half of it that can run in CI — HarfBuzz is the same shaper Android uses,
 * so if a conjunct does not collapse to a single glyph here, it will not render as
 * a ligature on a phone either.
 *
 * It catches the realistic failure: someone subsets a Bangla face, or swaps one for
 * a family without the Bengali shaping features, and every conjunct in the app
 * silently decomposes into letters with visible hasantas. That looks amateurish to
 * every single user, which is exactly why `11 §8.3` blocks a release on it.
 *
 * It does NOT prove positioning, spacing or line height — only that the glyphs the
 * shaper picks are the conjunct forms. The on-device test remains outstanding.
 */
const HERE = dirname(fileURLToPath(import.meta.url));
const FONTS = join(HERE, '..', '..', 'node_modules', '@expo-google-fonts');

const PACKAGE_BY_FAMILY: Record<string, string> = {
  HindSiliguri: 'hind-siliguri',
  BalooDa2: 'baloo-da-2',
  NotoSerifBengali: 'noto-serif-bengali',
};

/** `04 §4.3`'s conjunct list, verbatim. */
const CONJUNCTS = ['ক্ষ', 'ঙ্গ', 'ষ্ট', 'হ্ম', 'ন্ত্র', 'স্ত্র', 'ক্ত', 'দ্ধ'] as const;

interface Shaped {
  readonly glyphs: number[];
  readonly notdef: boolean;
}

function shaper(family: string): (text: string) => Shaped {
  const pkg = PACKAGE_BY_FAMILY[family];
  if (pkg === undefined) throw new Error(`no @expo-google-fonts package for ${family}`);
  // The lightest face this family ships. BalooDa2 has no 400 (`04 §4.1` restricts
  // the display family to 600/700), so the weight directory comes from the resolved
  // face name rather than being assumed to be 400Regular.
  const face = fontFace(family as never, 400);
  const weightDir = face.slice(face.indexOf('_') + 1);
  const bytes = readFileSync(join(FONTS, pkg, weightDir, `${face}.ttf`));
  const font = new Font(new Face(new Blob(new Uint8Array(bytes))));

  return (text: string): Shaped => {
    const buffer = new HbBuffer();
    buffer.addText(text);
    // Lets HarfBuzz pick the script and direction from the text itself, the same way
    // the platform shaper does — so the test cannot accidentally shape Bengali with
    // the default Latin script and pass for the wrong reason.
    buffer.guessSegmentProperties();
    shape(font, buffer);
    const glyphs = buffer.getGlyphInfos().map((g) => g.codepoint);
    return { glyphs, notdef: glyphs.includes(0) };
  };
}

describe.each(BANGLA_FAMILIES.map((f) => [f] as const))('Bangla shaping — %s', (family: string) => {
  const shape = shaper(family);

  it.each(CONJUNCTS.map((c) => [c] as const))(
    'renders %s as one ligature, not decomposed letters (04 §4.3)',
    (conjunct: string) => {
      const { glyphs, notdef } = shape(conjunct);
      expect(notdef, `${conjunct} has a .notdef glyph`).toBe(false);
      // Input is consonant + virama + consonant (5 code points for the three-part
      // ones). One output glyph means the shaper found the conjunct form.
      expect(glyphs.length, `${conjunct} shaped to ${glyphs.length} glyphs`).toBe(1);
    },
  );

  it('positions reph as a mark above the following consonant (র্ক)', () => {
    // Two glyphs is correct here: the reph is its own mark, not a ligature.
    const { glyphs, notdef } = shape('র্ক');
    expect(notdef).toBe(false);
    expect(glyphs.length).toBe(2);
  });

  it('renders the tagline with no missing glyph', () => {
    // CLAUDE.md §1: this string is the product's own wordplay, and ইংলিশ must
    // never be "corrected" — so it has to render.
    expect(shape('ইলিশ করো বড়, ইংলিশ স্কিল গড়ো').notdef).toBe(false);
  });

  it('covers the Bengali digits, which the UI shows as ০–৯', () => {
    expect(shape('০১২৩৪৫৬৭৮৯').notdef).toBe(false);
  });
});
