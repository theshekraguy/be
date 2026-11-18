import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { QUEST_METRIC_IDS } from '@boro/schemas';
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDb, type Database } from '../client.js';
import { quests } from '../schema/index.js';

/**
 * GQ10: `quests.metric` is one of exactly `QUEST_METRIC_IDS`. The DB CHECK and the
 * Zod enum move together; `apps/api`'s parity test ties the engine's map to the
 * same list. A metric the engine does not know is a quest that is never drawn.
 */
const MIGRATION = join(
  dirname(fileURLToPath(import.meta.url)),
  '..',
  '..',
  'migrations',
  '0007_quest_metric_check.sql',
);

/** The quoted values inside a CHECK's IN / ANY list, in the order written. */
function quotedValues(text: string): string[] {
  return [...text.matchAll(/'([a-z_]+)'/g)].map((m) => m[1] ?? '');
}

describe('quests.metric — the migration', () => {
  it('lists exactly the Zod enum', () => {
    const body = readFileSync(MIGRATION, 'utf8')
      .split('\n')
      .filter((l) => !l.startsWith('--'))
      .join('\n');
    expect(quotedValues(body).sort()).toEqual([...QUEST_METRIC_IDS].sort());
  });
});

const DATABASE_URL = process.env['DATABASE_URL'];
const describeDb = DATABASE_URL === undefined ? describe.skip : describe;

if (DATABASE_URL === undefined) {
  console.warn('questMetric.test: DATABASE_URL is not set — the DB suite was SKIPPED.');
}

describeDb('quests.metric — the applied constraint', () => {
  let db: Database;
  const slugs: string[] = [];

  beforeAll(() => {
    db = createDb({ url: DATABASE_URL as string, max: 2 });
  });

  afterAll(async () => {
    // `quests` is authored content, not a ledger, so these rows can go.
    for (const slug of slugs) await db.delete(quests).where(eq(quests.slug, slug));
  });

  const insert = (metric: string): Promise<unknown> => {
    const slug = `test-${randomUUID()}`;
    slugs.push(slug);
    return db.insert(quests).values({ slug, scope: 'daily', metric, target: 1 });
  };

  it('holds exactly the Zod enum', async () => {
    const rows = await db.execute<{ def: string }>(sql`
      SELECT pg_get_constraintdef(oid) AS def FROM pg_constraint
      WHERE conname = 'quests_metric_check' AND conrelid = 'quests'::regclass`);
    const def = rows[0]?.def;
    expect(def, 'quests_metric_check is missing — is 0007 applied?').toBeDefined();
    expect(quotedValues(def ?? '').sort()).toEqual([...QUEST_METRIC_IDS].sort());
  });

  it('accepts every metric in the enum', async () => {
    for (const metric of QUEST_METRIC_IDS) await expect(insert(metric)).resolves.toBeDefined();
  });

  it('rejects a metric the engine does not know', async () => {
    await expect(insert('minutes_listened')).rejects.toMatchObject({
      cause: { code: '23514', constraint_name: 'quests_metric_check' },
    });
  });
});
