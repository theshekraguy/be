/**
 * Checks what the Android bundle actually contains.
 *
 * Run after `expo export`. Two things it guards, both of which only an export can
 * show:
 *
 * 1. **The bundled font set.** Importing a font package by its ROOT pulls every
 *    weight and italic it ships — 62 TTFs instead of 15 the first time this ran,
 *    which is tens of megabytes against the 45 MB APK budget (`04 §7.1`). Only the
 *    faces `@boro/tokens` declares may be present.
 * 2. **The JS bundle size.** `04 §7.1` budgets 420 KB for the lesson screen after
 *    code splitting. This is the whole app's bundle, so it is a ceiling rather than
 *    that budget — it exists to make a jump visible in a diff.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const EXPORT = join(HERE, '..', '.expo', 'export');
const FACES = readFileSync(
  join(HERE, '..', '..', '..', 'packages', 'tokens', 'src', 'fontFaces.ts'),
  'utf8',
);

/** Parsed rather than imported: this runs as plain Node, with no TS loader. */
function declaredFaceCount() {
  const weights = [...FACES.matchAll(/\[fontFamily\.(\w+)\]: \[([\d, ]+)\]/g)];
  return weights
    .filter(([, family]) => family !== 'mono')
    .reduce((n, [, , list]) => n + list.split(',').length, 0);
}

const metadata = JSON.parse(readFileSync(join(EXPORT, 'metadata.json'), 'utf8'));
const assets = metadata.fileMetadata.android.assets ?? [];
const ttf = assets.filter((a) => a.ext === 'ttf');
const expected = declaredFaceCount();

const bundles = readdirSync(join(EXPORT, '_expo', 'static', 'js', 'android'));
const bundleBytes = bundles.reduce(
  (n, f) => n + statSync(join(EXPORT, '_expo', 'static', 'js', 'android', f)).size,
  0,
);

const problems = [];
if (ttf.length !== expected) {
  problems.push(
    `bundled ${ttf.length} font files, expected ${expected}. Import fonts by their ` +
      `per-weight subpath (@expo-google-fonts/inter/400Regular), never the package root.`,
  );
}
const CEILING_MB = 8;
if (bundleBytes > CEILING_MB * 1024 * 1024) {
  problems.push(
    `JS bundle is ${(bundleBytes / 1024 / 1024).toFixed(1)} MB, over the ${CEILING_MB} MB ceiling (04 §7.1).`,
  );
}

console.log(
  `fonts: ${ttf.length}/${expected} · js bundle: ${(bundleBytes / 1024 / 1024).toFixed(1)} MB`,
);
if (problems.length > 0) {
  for (const p of problems) console.error(`✗ ${p}`);
  process.exit(1);
}
console.log('Bundle contents are within budget.');
