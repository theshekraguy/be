/**
 * Font faces — the bridge between `04 §4.1`'s families and the names a renderer
 * can actually resolve.
 *
 * **Why this file exists.** React Native on Android does not synthesise a weight
 * from a family name. `{ fontFamily: 'Inter', fontWeight: '600' }` loads the
 * regular face and applies fake bold, which is visibly wrong and worse on Bangla
 * conjuncts than on Latin. Each (family, weight) must therefore be registered and
 * referenced as its own face — `Inter_600SemiBold` — which is also exactly how the
 * `@expo-google-fonts` packages name their assets, so the two cannot drift.
 *
 * It lives in `tokens` rather than `ui` because the same table drives three things
 * that must agree: what `apps/mobile` bundles, what `textStyle` emits, and what the
 * web `@font-face` rules declare. A test in `apps/mobile` asserts the bundled font
 * map covers this table exactly.
 */
import { fontFamily } from './typography.js';

/**
 * The weight suffix each face uses. These are Google Fonts' own names, not ours —
 * changing one would point at an asset that does not exist.
 */
export const FONT_WEIGHT_FACE = {
  400: '400Regular',
  500: '500Medium',
  600: '600SemiBold',
  700: '700Bold',
} as const;

export type FontWeight = keyof typeof FONT_WEIGHT_FACE;

export type FontFamilyName = (typeof fontFamily)[keyof typeof fontFamily];

/**
 * The weights we ship per family — deliberately the minimum the type scale uses.
 * Every extra face is bundle weight on a device with 2 GB of RAM (I7), and the
 * display family is restricted to 600/700 by `04 §4.1` anyway.
 */
export const FONT_FACES: Record<FontFamilyName, readonly FontWeight[]> = {
  [fontFamily.displayLatin]: [600, 700],
  [fontFamily.displayBangla]: [600, 700],
  [fontFamily.uiLatin]: [400, 500, 600, 700],
  [fontFamily.uiBangla]: [400, 500, 600, 700],
  [fontFamily.readLatin]: [400],
  [fontFamily.readBangla]: [400],
  [fontFamily.ipa]: [400],
  // Admin only (`04 §4.1`), so it is never in the mobile bundle.
  [fontFamily.mono]: [400, 700],
};

/** The Bangla faces. `04 §4.1`: Bangla must never fall back to a Latin family. */
export const BANGLA_FAMILIES: readonly FontFamilyName[] = [
  fontFamily.displayBangla,
  fontFamily.uiBangla,
  fontFamily.readBangla,
];

/** Families bundled into the mobile app — everything but the admin-only mono face. */
export const MOBILE_FAMILIES: readonly FontFamilyName[] = (
  Object.keys(FONT_FACES) as FontFamilyName[]
).filter((f) => f !== fontFamily.mono);

/**
 * Resolves a family and weight to a registered face name.
 *
 * An unavailable weight falls back to the nearest heavier face, then the nearest
 * lighter one, rather than to a different family: a wrong weight is a small visual
 * error, and a Latin fallback for Bangla is unreadable text (`04 §4.1`).
 */
export function fontFace(family: FontFamilyName, weight: FontWeight): string {
  const available = FONT_FACES[family];
  const exact = available.includes(weight)
    ? weight
    : [...available].sort((a, b) => a - b).find((w) => w > weight);
  const resolved = exact ?? [...available].sort((a, b) => b - a)[0];
  if (resolved === undefined) {
    throw new Error(`No faces declared for ${family} — FONT_FACES is incomplete.`);
  }
  return `${family}_${FONT_WEIGHT_FACE[resolved]}`;
}

/** Every face name we ship, for the mobile font map and the web `@font-face` set. */
export function allFaces(families: readonly FontFamilyName[] = MOBILE_FAMILIES): string[] {
  return families.flatMap((family) =>
    FONT_FACES[family].map((w) => `${family}_${FONT_WEIGHT_FACE[w]}`),
  );
}
