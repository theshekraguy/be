import { join } from 'node:path';
import { createSql, listApprovedWords, wrapSql } from '@boro/db';
import { resolveStagePaths } from './src/args.js';
import { runExport } from './src/run.js';

/**
 * Stage 5b (`21 §3`, `21 §13` CSQ10): writes the words a human approved in the word
 * editor (T-071) from Postgres to `data/final/words.jsonl`, which `07-generate-ex` and
 * `08-validate` then read instead of the AI drafts. Read-only on the database.
 *
 *   DATABASE_URL=… pnpm --filter @boro/content-pipeline run export-words
 */
const root = import.meta.dirname;
const paths = resolveStagePaths(process.argv.slice(2), {
  rawDir: join(root, '.cache', 'raw'),
  stageDir: join(root, 'out', 'stage'),
});

const url = process.env['DATABASE_URL'];
if (url === undefined || url.length === 0) throw new Error('DATABASE_URL is not set');

const sql = createSql({ url, max: 1 });
try {
  const db = wrapSql(sql);
  await runExport(paths.stageDir, join(root, 'data', 'final'), () => listApprovedWords(db));
} finally {
  await sql.end({ timeout: 5 });
}
