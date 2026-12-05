/**
 * The admin's web fonts. `@boro/tokens`' `textStyle` names a registered face —
 * `Inter_600SemiBold`, not `Inter` plus a weight (`fontFaces.ts`) — and a browser
 * knows no such family until it is declared. Without this every admin string fell
 * back to the browser's default serif.
 *
 * The files are the same `@expo-google-fonts` TTFs, at the same versions, that
 * `apps/mobile` bundles, so the admin and the app draw identical glyphs. Bangla
 * ships full here too: subsetting by codepoint is what breaks conjuncts (`04 §4.1`).
 *
 * The face names come from the tokens table (`allFaces(ADMIN_FAMILIES)`); a test
 * asserts this map and that list agree in both directions, and that every face a
 * type token can resolve to for these families is here.
 *
 * `JetBrainsMono` (the admin-only mono, `04 §4.1`) is not bundled: no package for it
 * is installed. The one place that uses it, the audit JSON, falls back to the
 * browser's monospace (`AuditPage.tsx`).
 */
import { FONT_FACES, FONT_WEIGHT_FACE, fontFamily, type FontFamilyName } from '@boro/tokens';
import Baloo2_600SemiBold from '@expo-google-fonts/baloo-2/600SemiBold/Baloo2_600SemiBold.ttf?url';
import Baloo2_700Bold from '@expo-google-fonts/baloo-2/700Bold/Baloo2_700Bold.ttf?url';
import BalooDa2_600SemiBold from '@expo-google-fonts/baloo-da-2/600SemiBold/BalooDa2_600SemiBold.ttf?url';
import BalooDa2_700Bold from '@expo-google-fonts/baloo-da-2/700Bold/BalooDa2_700Bold.ttf?url';
import CharisSIL_400Regular from '@expo-google-fonts/charis-sil/400Regular/CharisSIL_400Regular.ttf?url';
import HindSiliguri_400Regular from '@expo-google-fonts/hind-siliguri/400Regular/HindSiliguri_400Regular.ttf?url';
import HindSiliguri_500Medium from '@expo-google-fonts/hind-siliguri/500Medium/HindSiliguri_500Medium.ttf?url';
import HindSiliguri_600SemiBold from '@expo-google-fonts/hind-siliguri/600SemiBold/HindSiliguri_600SemiBold.ttf?url';
import HindSiliguri_700Bold from '@expo-google-fonts/hind-siliguri/700Bold/HindSiliguri_700Bold.ttf?url';
import Inter_400Regular from '@expo-google-fonts/inter/400Regular/Inter_400Regular.ttf?url';
import Inter_500Medium from '@expo-google-fonts/inter/500Medium/Inter_500Medium.ttf?url';
import Inter_600SemiBold from '@expo-google-fonts/inter/600SemiBold/Inter_600SemiBold.ttf?url';
import Inter_700Bold from '@expo-google-fonts/inter/700Bold/Inter_700Bold.ttf?url';

/**
 * The families the admin draws with: UI and display, Latin and Bangla, and IPA for
 * the word editor's pronunciation fields. The reading serifs are learner-only.
 */
export const ADMIN_FAMILIES: readonly FontFamilyName[] = [
  fontFamily.uiLatin,
  fontFamily.uiBangla,
  fontFamily.displayLatin,
  fontFamily.displayBangla,
  fontFamily.ipa,
];

/** Face name → served URL. Keys are exactly `allFaces(ADMIN_FAMILIES)`. */
export const ADMIN_FONT_FILES: Readonly<Record<string, string>> = {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
  HindSiliguri_400Regular,
  HindSiliguri_500Medium,
  HindSiliguri_600SemiBold,
  HindSiliguri_700Bold,
  Baloo2_600SemiBold,
  Baloo2_700Bold,
  BalooDa2_600SemiBold,
  BalooDa2_700Bold,
  CharisSIL_400Regular,
};

export interface AdminFontFace {
  readonly name: string;
  readonly url: string;
  /** The CSS weight the face is declared at, so the browser never synthesises a bold. */
  readonly weight: string;
}

/**
 * Every face to declare, from the tokens table. Each is declared at its real weight:
 * `textStyle` sends `fontWeight: '600'` with `Inter_600SemiBold`, and a face declared
 * at the default 400 would get a fake bold drawn on top of the real one.
 */
export function adminFontFaces(): AdminFontFace[] {
  return ADMIN_FAMILIES.flatMap((family) =>
    FONT_FACES[family].map((weight) => {
      const name = `${family}_${FONT_WEIGHT_FACE[weight]}`;
      const url = ADMIN_FONT_FILES[name];
      if (url === undefined) {
        throw new Error(`No font file for ${name} — ADMIN_FONT_FILES is incomplete.`);
      }
      return { name, url, weight: String(weight) };
    }),
  );
}

/**
 * Declares the faces on `document.fonts`. A face downloads only when a string uses
 * it. `swap` shows the fallback while a file loads rather than invisible text.
 * Does nothing where the Font Loading API is missing (jsdom).
 */
export function registerAdminFonts(doc: Document = document): number {
  if (typeof FontFace === 'undefined' || !('fonts' in doc)) return 0;
  const faces = adminFontFaces();
  for (const face of faces) {
    doc.fonts.add(
      new FontFace(face.name, `url(${face.url})`, {
        weight: face.weight,
        style: 'normal',
        display: 'swap',
      }),
    );
  }
  return faces.length;
}
