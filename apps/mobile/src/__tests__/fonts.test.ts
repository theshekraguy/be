import { readFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { BANGLA_FAMILIES, FONT_FACES, allFaces, fontFamily } from '@boro/tokens';

/**
 * The font manifest is checked by PARSING `src/fonts/fonts.ts` rather than importing
 * it. Its imports resolve to `require('…ttf')`, which only Metro understands — so a
 * runtime import here would need a bundler, and the thing worth asserting is static
 * anyway: that the manifest lists exactly the faces the type scale asks for, and
 * that each asset is really on disk.
 */
const HERE = dirname(fileURLToPath(import.meta.url));
const APP = join(HERE, '..', '..');
const MANIFEST = readFileSync(join(APP, 'src', 'fonts', 'fonts.ts'), 'utf8');
/** Comments explain the rules below, so a rule must not match its own explanation. */
const MANIFEST_CODE = MANIFEST.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');

function manifestFaces(): string[] {
  const body = MANIFEST.slice(
    MANIFEST.indexOf('export const FONT_ASSETS = {'),
    MANIFEST.indexOf('} as const;'),
  );
  return [...body.matchAll(/^\s{2}([A-Za-z0-9]+_[A-Za-z0-9]+),$/gm)].map((m) => m[1] as string);
}

/** `Inter_600SemiBold` → `@expo-google-fonts/inter/600SemiBold/Inter_600SemiBold.ttf` */
function assetPath(face: string): string {
  const [family = '', weight = ''] = face.split('_');
  const pkg = family
    // Baloo2 → baloo-2, BalooDa2 → baloo-da-2, SourceSerif4 → source-serif-4
    .replace(/([a-z])([A-Z0-9])/g, '$1-$2')
    .replace(/([A-Z])([A-Z][a-z])/g, '$1-$2')
    .toLowerCase();
  return join(APP, 'node_modules', '@expo-google-fonts', pkg, weight, `${face}.ttf`);
}

describe('the bundled font manifest (04 §4.1)', () => {
  it('lists exactly the faces the type scale asks for, in both directions', () => {
    // Both directions on purpose. A missing face means a style silently falls back;
    // an extra one is dead weight in a 45 MB APK budget (`04 §7.1`).
    expect([...manifestFaces()].sort()).toEqual([...allFaces()].sort());
  });

  it('ships every asset it claims to', () => {
    for (const face of manifestFaces()) {
      expect(existsSync(assetPath(face)), `${face} is missing at ${assetPath(face)}`).toBe(true);
    }
  });

  it('keeps the admin-only mono face out of the bundle (20 §5.3)', () => {
    expect(manifestFaces().some((f) => f.startsWith(fontFamily.mono))).toBe(false);
    expect(MANIFEST_CODE.toLowerCase()).not.toContain('jetbrains');
  });

  it('bundles all three Bangla families, each at every weight declared', () => {
    // Bangla must never fall back to a Latin family (`04 §4.1`), which means every
    // weight a Bangla style uses has to be present — there is nothing to fall to.
    for (const family of BANGLA_FAMILIES) {
      for (const weight of FONT_FACES[family]) {
        expect(manifestFaces(), `${family} ${weight}`).toContain(
          `${family}_${weight === 400 ? '400Regular' : weight === 500 ? '500Medium' : weight === 600 ? '600SemiBold' : '700Bold'}`,
        );
      }
    }
  });

  it('does not subset a Bangla face', () => {
    // `04 §4.1`: subset Latin, ship Bangla FULL. The `@expo-google-fonts` assets are
    // whole TTFs, so the guard is that nobody introduces a subsetting step — a
    // `unicodeRange` or a `subset` option appearing here is the failure.
    expect(MANIFEST_CODE).not.toMatch(/unicodeRange|subset/i);
  });
});
