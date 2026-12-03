import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { badgeArt } from '../art';

/** The 20 slugs the server seeds, read from the migration rather than restated. */
function seededSlugs(): string[] {
  const sql = readFileSync(
    join(
      __dirname,
      '..',
      '..',
      '..',
      '..',
      '..',
      'packages',
      'db',
      'migrations',
      '0010_achievements_v01.sql',
    ),
    'utf8',
  );
  return [...sql.matchAll(/^\s+\('([a-z0-9-]+)', '[a-z]+', [123],/gm)].map((m) => m[1] ?? '');
}

describe('badgeArt', () => {
  it('has an emblem for every achievement the server seeds', () => {
    const slugs = seededSlugs();
    expect(slugs).toHaveLength(20);
    for (const slug of slugs) expect(badgeArt(slug, 'bronze'), slug).toBeDefined();
  });

  it('frames a badge by its tier and keeps its emblem', () => {
    const bronze = badgeArt('first-catch', 'bronze');
    const gold = badgeArt('first-catch', 'gold');
    expect(bronze?.emblem).toBe(gold?.emblem);
    expect(bronze?.frame).not.toBe(gold?.frame);
    expect(badgeArt('first-catch', 'silver')?.frame).not.toBe(bronze?.frame);
  });

  it('gives no art for a slug this build does not know, so the badge falls back', () => {
    expect(badgeArt('added-on-the-server-later', 'gold')).toBeUndefined();
    expect(badgeArt('toString', 'gold')).toBeUndefined();
  });
});
