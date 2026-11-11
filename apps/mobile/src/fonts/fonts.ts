/**
 * The bundled font assets — `04 §4.1`: everything is bundled via `expo-font`, so
 * there is no network fetch and no FOUT, and **Bangla ships full**. Subsetting a
 * Bangla face by codepoint is what breaks conjuncts, and conjuncts are most of
 * written Bangla.
 *
 * One entry per registered face, named exactly as `@boro/tokens`' `allFaces()`
 * lists them. A test asserts the two agree in both directions, so a type style can
 * never ask for a face this map does not load.
 *
 * JetBrains Mono is deliberately absent: `04 §4.1` makes it admin-only, and
 * `20 §5.3` keeps the admin surface out of the mobile bundle entirely.
 *
 * Every import is a PER-WEIGHT SUBPATH, not the package root. The root index
 * re-exports every weight and italic a family ships, and Metro bundles whatever is
 * required — importing the root pulled 62 TTFs into the APK instead of 15, which is
 * tens of megabytes against a 45 MB budget (`04 §7.1`).
 */
import { Baloo2_600SemiBold } from '@expo-google-fonts/baloo-2/600SemiBold';
import { Baloo2_700Bold } from '@expo-google-fonts/baloo-2/700Bold';
import { BalooDa2_600SemiBold } from '@expo-google-fonts/baloo-da-2/600SemiBold';
import { BalooDa2_700Bold } from '@expo-google-fonts/baloo-da-2/700Bold';
import { Inter_400Regular } from '@expo-google-fonts/inter/400Regular';
import { Inter_500Medium } from '@expo-google-fonts/inter/500Medium';
import { Inter_600SemiBold } from '@expo-google-fonts/inter/600SemiBold';
import { Inter_700Bold } from '@expo-google-fonts/inter/700Bold';
import { HindSiliguri_400Regular } from '@expo-google-fonts/hind-siliguri/400Regular';
import { HindSiliguri_500Medium } from '@expo-google-fonts/hind-siliguri/500Medium';
import { HindSiliguri_600SemiBold } from '@expo-google-fonts/hind-siliguri/600SemiBold';
import { HindSiliguri_700Bold } from '@expo-google-fonts/hind-siliguri/700Bold';
import { SourceSerif4_400Regular } from '@expo-google-fonts/source-serif-4/400Regular';
import { NotoSerifBengali_400Regular } from '@expo-google-fonts/noto-serif-bengali/400Regular';
import { CharisSIL_400Regular } from '@expo-google-fonts/charis-sil/400Regular';

export const FONT_ASSETS = {
  Baloo2_600SemiBold,
  Baloo2_700Bold,
  BalooDa2_600SemiBold,
  BalooDa2_700Bold,
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
  HindSiliguri_400Regular,
  HindSiliguri_500Medium,
  HindSiliguri_600SemiBold,
  HindSiliguri_700Bold,
  SourceSerif4_400Regular,
  NotoSerifBengali_400Regular,
  CharisSIL_400Regular,
} as const;

export type BundledFace = keyof typeof FONT_ASSETS;
