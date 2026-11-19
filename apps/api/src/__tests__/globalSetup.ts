import { createSql, seedMvp, wrapSql } from '@boro/db';

/**
 * Seeds the MVP fixtures ONCE, before any test file starts.
 *
 * Every integration spec calls `seedMvp` in its own `beforeAll`, and Vitest runs the
 * files in parallel. On a fresh database two files can then insert the same `units`
 * row at the same moment: the upsert's arbiter is the primary key, so the race
 * surfaces on the OTHER unique index (`units_course_id_slug_key`) as a 23505, and one
 * file's whole suite is skipped. Once the rows exist, every later `seedMvp` is a
 * conflict on the primary key, which the upsert handles. Without `DATABASE_URL` the
 * integration specs skip themselves, and so does this.
 */
export async function setup(): Promise<void> {
  const url = process.env['DATABASE_URL'];
  if (url === undefined) return;
  const sql = createSql({ url, max: 1 });
  try {
    await seedMvp(wrapSql(sql));
  } finally {
    await sql.end();
  }
}
