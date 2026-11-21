/**
 * Placeholder tree / seed / layer sprites for the Underwater Forest.
 *
 * Real atlases replace THIS MODULE ONLY — same `(species, stage)` keys, same
 * Picture cache shape. Until then every draw is a simple kelp/meghna shape
 * recorded once via Skia `createPicture`.
 */
import { Skia, createPicture, type SkPicture } from '@shopify/react-native-skia';
import type { TreeSpecies } from '@boro/schemas';
import { FOREST_SCENE, palette } from '@boro/tokens';

const SIZE = FOREST_SCENE.treeBaseSize;

type SpriteKey =
  `${TreeSpecies}-${0 | 1 | 2 | 3 | 4 | 5}` | 'seed' | 'layer-far' | 'layer-mid' | 'layer-near';

const cache = new Map<SpriteKey, SkPicture>();

function paint(color: string): ReturnType<typeof Skia.Paint> {
  const p = Skia.Paint();
  p.setAntiAlias(true);
  p.setColor(Skia.Color(color));
  return p;
}

function trunkColor(species: TreeSpecies): string {
  switch (species) {
    case 'hijol':
      return palette.kelp[800];
    case 'koroch':
      return palette.kelp[700];
    case 'sundari':
      return palette.meghna[600];
    case 'bot':
      return palette.kelp[900];
  }
}

function canopyColor(species: TreeSpecies, stage: number): string {
  const steps = [
    palette.kelp[400],
    palette.kelp[500],
    palette.kelp[500],
    palette.kelp[600],
    palette.kelp[600],
    palette.kelp[700],
  ] as const;
  const base = steps[Math.max(0, Math.min(5, stage))] ?? palette.kelp[500];
  if (species === 'sundari') return palette.teal[600];
  if (species === 'bot') return palette.kelp[500];
  return base;
}

function recordTree(species: TreeSpecies, stage: 0 | 1 | 2 | 3 | 4 | 5): SkPicture {
  return createPicture(
    (canvas) => {
      const cx = SIZE / 2;
      const ground = SIZE * 0.92;
      const trunkW = 4 + stage;
      const trunkH = SIZE * (0.28 + stage * 0.08);
      const trunk = paint(trunkColor(species));
      canvas.drawRect(Skia.XYWHRect(cx - trunkW / 2, ground - trunkH, trunkW, trunkH), trunk);

      if (stage === 0) {
        // Seed / sprout tip.
        const tip = paint(canopyColor(species, 0));
        canvas.drawCircle(cx, ground - trunkH - 4, 5, tip);
        return;
      }

      const canopy = paint(canopyColor(species, stage));
      const r = SIZE * (0.16 + stage * 0.05);
      const cy = ground - trunkH - r * 0.35;
      canvas.drawCircle(cx, cy, r, canopy);
      if (stage >= 3) {
        canvas.drawCircle(cx - r * 0.55, cy + r * 0.15, r * 0.7, canopy);
        canvas.drawCircle(cx + r * 0.55, cy + r * 0.15, r * 0.7, canopy);
      }
      if (stage >= 5) {
        const fruit = paint(palette.gold[400]);
        canvas.drawCircle(cx - r * 0.2, cy + r * 0.4, 3, fruit);
        canvas.drawCircle(cx + r * 0.35, cy + r * 0.1, 3, fruit);
      }
      if (species === 'sundari' && stage >= 2) {
        const root = paint(trunkColor(species));
        canvas.drawRect(Skia.XYWHRect(cx - trunkW * 2, ground - 4, trunkW * 0.7, 8), root);
        canvas.drawRect(Skia.XYWHRect(cx + trunkW, ground - 4, trunkW * 0.7, 8), root);
      }
    },
    { width: SIZE, height: SIZE },
  );
}

function recordSeed(): SkPicture {
  return createPicture(
    (canvas) => {
      const s = FOREST_SCENE.seedSize;
      const body = paint(palette.kelp[700]);
      canvas.drawOval(Skia.XYWHRect(s * 0.2, s * 0.35, s * 0.6, s * 0.45), body);
      const sprout = paint(palette.kelp[400]);
      canvas.drawCircle(s * 0.5, s * 0.28, 4, sprout);
    },
    { width: FOREST_SCENE.seedSize, height: FOREST_SCENE.seedSize },
  );
}

function recordLayer(kind: 'far' | 'mid' | 'near'): SkPicture {
  const w = 240;
  const h = FOREST_SCENE.height;
  return createPicture(
    (canvas) => {
      if (kind === 'far') {
        const silt = paint(palette.meghna[700]);
        silt.setAlphaf(0.55);
        canvas.drawRect(Skia.XYWHRect(0, h * 0.55, w, h * 0.45), silt);
        const dune = paint(palette.meghna[600]);
        dune.setAlphaf(0.35);
        canvas.drawOval(Skia.XYWHRect(-20, h * 0.62, 160, 80), dune);
        canvas.drawOval(Skia.XYWHRect(100, h * 0.68, 180, 70), dune);
      } else if (kind === 'mid') {
        const rock = paint(palette.meghna[500]);
        rock.setAlphaf(0.5);
        canvas.drawOval(Skia.XYWHRect(20, h * 0.7, 48, 28), rock);
        canvas.drawOval(Skia.XYWHRect(100, h * 0.74, 36, 22), rock);
        canvas.drawOval(Skia.XYWHRect(170, h * 0.71, 52, 30), rock);
      } else {
        const weed = paint(palette.kelp[600]);
        weed.setAlphaf(0.45);
        for (let i = 0; i < 6; i++) {
          const x = 16 + i * 38;
          canvas.drawRect(Skia.XYWHRect(x, h * 0.72, 5, h * 0.2), weed);
        }
      }
    },
    { width: w, height: h },
  );
}

function keyFor(species: TreeSpecies, stage: number): SpriteKey {
  const s = Math.max(0, Math.min(5, Math.trunc(stage))) as 0 | 1 | 2 | 3 | 4 | 5;
  return `${species}-${s}`;
}

/** One cached Picture per (species, stage). Recorded once. */
export function treePicture(species: TreeSpecies, stage: number): SkPicture {
  const key = keyFor(species, stage);
  const hit = cache.get(key);
  if (hit !== undefined) return hit;
  const stageN = Math.max(0, Math.min(5, Math.trunc(stage))) as 0 | 1 | 2 | 3 | 4 | 5;
  const speciesName = species;
  const pic = recordTree(speciesName, stageN);
  cache.set(key, pic);
  return pic;
}

export function seedPicture(): SkPicture {
  const hit = cache.get('seed');
  if (hit !== undefined) return hit;
  const pic = recordSeed();
  cache.set('seed', pic);
  return pic;
}

export function layerPicture(kind: 'far' | 'mid' | 'near'): SkPicture {
  const key = `layer-${kind}` as SpriteKey;
  const hit = cache.get(key);
  if (hit !== undefined) return hit;
  const pic = recordLayer(kind);
  cache.set(key, pic);
  return pic;
}

/** Luminance-preserving saturation matrix for vigour (1 = full colour). */
export function saturationMatrix(amount: number): number[] {
  const s = Math.max(0, Math.min(1, amount));
  const inv = 1 - s;
  const r = 0.213 * inv;
  const g = 0.715 * inv;
  const b = 0.072 * inv;
  return [r + s, g, b, 0, 0, r, g + s, b, 0, 0, r, g, b + s, 0, 0, 0, 0, 0, 1, 0];
}

/** Test helper — clears the Picture cache between suites if needed. */
export function clearSpriteCache(): void {
  cache.clear();
}
