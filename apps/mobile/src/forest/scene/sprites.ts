/**
 * Tree / seed / layer sprites for the Underwater Forest, each recorded once
 * via Skia `createPicture` and cached by key.
 *
 * Trees are painted from `treeArt.ts` (pure shapes per species and stage).
 * Real atlases may replace these later — same `(species, stage)` keys, same
 * Picture cache shape.
 */
import {
  PaintStyle,
  Skia,
  StrokeCap,
  createPicture,
  type SkCanvas,
  type SkPicture,
} from '@shopify/react-native-skia';
import type { TreeSpecies } from '@boro/schemas';
import { FOREST_SCENE, palette } from '@boro/tokens';
import { treeShapes, type Shape } from './treeArt';

const SIZE = FOREST_SCENE.treeBaseSize;

type SpriteKey =
  | `${TreeSpecies}-${0 | 1 | 2 | 3 | 4 | 5}`
  | 'seed'
  | `layer-${'far' | 'mid' | 'near'}-${number}x${number}`;

const cache = new Map<SpriteKey, SkPicture>();

function paint(color: string): ReturnType<typeof Skia.Paint> {
  const p = Skia.Paint();
  p.setAntiAlias(true);
  p.setColor(Skia.Color(color));
  return p;
}

function paintShape(canvas: SkCanvas, shape: Shape): void {
  const p = paint(shape.color);
  p.setAlphaf(shape.alpha);
  if (shape.kind === 'oval') {
    const rect = Skia.XYWHRect(
      shape.cx - shape.rx,
      shape.cy - shape.ry,
      shape.rx * 2,
      shape.ry * 2,
    );
    if (shape.rotate === 0) {
      canvas.drawOval(rect, p);
      return;
    }
    canvas.save();
    canvas.rotate(shape.rotate, shape.cx, shape.cy);
    canvas.drawOval(rect, p);
    canvas.restore();
    return;
  }
  if (shape.kind === 'poly') {
    const [first, ...rest] = shape.points;
    if (first === undefined) return;
    const path = Skia.PathBuilder.Make().moveTo(first[0], first[1]);
    for (const [x, y] of rest) path.lineTo(x, y);
    canvas.drawPath(path.close().build(), p);
    return;
  }
  p.setStyle(PaintStyle.Stroke);
  p.setStrokeWidth(shape.width);
  p.setStrokeCap(StrokeCap.Round);
  const path = Skia.PathBuilder.Make()
    .moveTo(shape.from[0], shape.from[1])
    .quadTo(shape.via[0], shape.via[1], shape.to[0], shape.to[1])
    .build();
  canvas.drawPath(path, p);
}

function recordTree(species: TreeSpecies, stage: 0 | 1 | 2 | 3 | 4 | 5): SkPicture {
  return createPicture(
    (canvas) => {
      for (const shape of treeShapes(species, stage)) paintShape(canvas, shape);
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

/**
 * A background layer recorded at the scene's own size, so it fills the screen
 * without tiling. Shapes are fractions of the size; the real art replaces them.
 */
function recordLayer(kind: 'far' | 'mid' | 'near', w: number, h: number): SkPicture {
  return createPicture(
    (canvas) => {
      if (kind === 'far') {
        const silt = paint(palette.meghna[700]);
        silt.setAlphaf(0.55);
        canvas.drawRect(Skia.XYWHRect(0, h * 0.7, w, h * 0.3), silt);
        const dune = paint(palette.meghna[600]);
        dune.setAlphaf(0.35);
        canvas.drawOval(Skia.XYWHRect(-w * 0.1, h * 0.72, w * 0.7, h * 0.16), dune);
        canvas.drawOval(Skia.XYWHRect(w * 0.45, h * 0.76, w * 0.7, h * 0.14), dune);
      } else if (kind === 'mid') {
        const rock = paint(palette.meghna[500]);
        rock.setAlphaf(0.5);
        canvas.drawOval(Skia.XYWHRect(w * 0.06, h * 0.84, w * 0.16, h * 0.05), rock);
        canvas.drawOval(Skia.XYWHRect(w * 0.42, h * 0.88, w * 0.12, h * 0.04), rock);
        canvas.drawOval(Skia.XYWHRect(w * 0.74, h * 0.85, w * 0.18, h * 0.05), rock);
      } else {
        const weed = paint(palette.kelp[600]);
        weed.setAlphaf(0.45);
        const blades = 9;
        for (let i = 0; i < blades; i++) {
          const x = (w * (i + 0.5)) / blades;
          const tall = h * (0.06 + ((i * 7) % 5) * 0.012);
          canvas.drawRect(Skia.XYWHRect(x, h - tall, 4, tall), weed);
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

/** One cached Picture per layer and (rounded) scene size; a rotation records a new one. */
export function layerPicture(
  kind: 'far' | 'mid' | 'near',
  width: number,
  height: number,
): SkPicture {
  const w = Math.max(1, Math.round(width));
  const h = Math.max(1, Math.round(height));
  const key: SpriteKey = `layer-${kind}-${w}x${h}`;
  const hit = cache.get(key);
  if (hit !== undefined) return hit;
  const pic = recordLayer(kind, w, h);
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
