import { describe, expect, it } from 'vitest';
import type { TreeSpecies } from '@boro/schemas';
import { FOREST_SCENE, palette } from '@boro/tokens';
import { TREE_GROUND, TREE_MARGIN, shapeBounds, treeHeight, treeShapes } from '../treeArt';

const SPECIES: readonly TreeSpecies[] = ['hijol', 'koroch', 'sundari', 'bot'];
const STAGES = [0, 1, 2, 3, 4, 5] as const;
const SIZE = FOREST_SCENE.treeBaseSize;

function top(species: TreeSpecies, stage: number): number {
  return Math.min(...treeShapes(species, stage).map((s) => shapeBounds(s).minY));
}

function colours(species: TreeSpecies, stage: number): string[] {
  return treeShapes(species, stage).map((s) => s.color);
}

describe('treeShapes', () => {
  it('keeps every shape of every species and stage inside the sprite box', () => {
    for (const species of SPECIES) {
      for (const stage of STAGES) {
        for (const shape of treeShapes(species, stage)) {
          const b = shapeBounds(shape);
          expect(b.minX, `${species} ${stage}`).toBeGreaterThanOrEqual(TREE_MARGIN - 1e-9);
          expect(b.maxX, `${species} ${stage}`).toBeLessThanOrEqual(SIZE - TREE_MARGIN + 1e-9);
          expect(b.minY, `${species} ${stage}`).toBeGreaterThanOrEqual(TREE_MARGIN - 1e-9);
          expect(b.maxY, `${species} ${stage}`).toBeLessThanOrEqual(SIZE);
        }
      }
    }
  });

  it('grows: a later stage reaches at least as high and draws at least as much', () => {
    for (const species of SPECIES) {
      for (const stage of STAGES.slice(1)) {
        expect(top(species, stage)).toBeLessThanOrEqual(top(species, stage - 1));
        expect(treeShapes(species, stage).length).toBeGreaterThanOrEqual(
          treeShapes(species, stage - 1).length,
        );
      }
    }
  });

  it('stands every tree on the riverbed', () => {
    for (const species of SPECIES) {
      for (const stage of STAGES) {
        const bottom = Math.max(...treeShapes(species, stage).map((s) => shapeBounds(s).maxY));
        expect(bottom).toBeGreaterThanOrEqual(TREE_GROUND - 1e-9);
      }
    }
  });

  it('gives each species its signature once it is a young tree', () => {
    expect(colours('hijol', 3)).toContain(palette.korai[300]);
    expect(colours('hijol', 2)).not.toContain(palette.korai[300]);
    expect(colours('koroch', 3)).toContain(palette.silver[100]);
    expect(colours('sundari', 4)).toContain(palette.teal[200]);
    expect(colours('bot', 5)).toContain(palette.gold[300]);
    // Stilt roots: সুন্দরী draws curves before its trunk from the sapling on.
    const sundari = treeShapes('sundari', 2);
    const trunkAt = sundari.findIndex((s) => s.kind === 'poly');
    expect(sundari.slice(0, trunkAt).some((s) => s.kind === 'curve')).toBe(true);
  });

  it('is deterministic and clamps a bad stage', () => {
    expect(treeShapes('bot', 4)).toEqual(treeShapes('bot', 4));
    expect(treeShapes('hijol', -3)).toEqual(treeShapes('hijol', 0));
    expect(treeShapes('hijol', 9)).toEqual(treeShapes('hijol', 5));
    expect(treeShapes('hijol', Number.NaN)).toEqual(treeShapes('hijol', 0));
  });
});

describe('treeHeight', () => {
  it('is the bed-to-top height, positive, and grows with the stage', () => {
    for (const species of SPECIES) {
      expect(treeHeight(species, 0)).toBeGreaterThan(0);
      expect(treeHeight(species, 0)).toBeCloseTo(TREE_GROUND - top(species, 0), 9);
      for (const stage of STAGES.slice(1)) {
        expect(treeHeight(species, stage)).toBeGreaterThanOrEqual(treeHeight(species, stage - 1));
      }
    }
  });
});
