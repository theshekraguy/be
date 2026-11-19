import { createSql, wrapSql } from '../client.js';
import { seedMvp } from '../seed/mvp.js';

/**
 * Seeds the MVP fixtures ONCE, before any test file starts — the same fix as the API
 * suite's (`24 §6`). Parallel files each call `seedMvp`; on a fresh database their
 * first inserts of the same row collide on a non-arbiter unique index
 * (`lessons_unit_id_slug_key`) and a whole file's suite is skipped. Once the rows
 * exist, every later call is a primary-key conflict the upsert handles.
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
