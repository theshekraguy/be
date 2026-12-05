import { join } from 'node:path';
import { parseEnrichArgs } from './src/args.js';
import { ENRICH_DEFAULT_MAX_REQUESTS } from './src/constants.js';
import { limitRequests } from './src/enrich.js';
import { runEnrich, runEnrichPilot } from './src/run.js';
import { PILOT_DIR } from './src/sources.js';
import {
  WORKERS_AI_MODEL,
  createWorkersAiComplete,
  workersAiConfigFromEnv,
} from './src/workersAi.js';

/**
 * Stage 4 (`21 §6`, CSQ6): AI drafts of every selected word, on Cloudflare Workers AI's
 * free allocation with Gemma 4. Needs `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN`
 * in `tools/content/.env` (gitignored) or the environment. `21 §6.3` has the steps.
 *
 *   pnpm --filter @boro/content-pipeline run enrich-ai --pilot 20     the founder's pilot
 *   pnpm --filter @boro/content-pipeline run enrich-ai                one day's batch
 *
 * Every run stops at `--max-requests` (default ≈ one day's free allowance) or at
 * Cloudflare's daily limit, and the next run resumes by lemma.
 */
const root = import.meta.dirname;
const args = parseEnrichArgs(process.argv.slice(2), {
  rawDir: join(root, '.cache', 'raw'),
  stageDir: join(root, 'out', 'stage'),
  maxRequests: ENRICH_DEFAULT_MAX_REQUESTS,
});

try {
  process.loadEnvFile(join(root, '.env'));
} catch (err) {
  // No file is fine when the variables are already in the environment; the check below says.
  if (!(err instanceof Error && 'code' in err && err.code === 'ENOENT')) throw err;
}

const complete = limitRequests(
  createWorkersAiComplete(
    { ...workersAiConfigFromEnv(process.env), jsonMode: args.jsonMode, thinking: args.thinking },
    { log: console.log },
  ),
  args.maxRequests,
);
const nowIso = (): string => new Date().toISOString();
const draftDir = join(root, 'data', 'draft');

console.log(
  `enrich: ${WORKERS_AI_MODEL} on Cloudflare Workers AI, at most ${args.maxRequests} requests` +
    `${args.thinking ? ', thinking on' : ''}${args.jsonMode ? '' : ', JSON mode off'}`,
);
if (args.pilot !== null) {
  await runEnrichPilot(args.stageDir, join(draftDir, PILOT_DIR), args.pilot, complete, nowIso);
  console.log('pilot: done. The full batch does not start until you run it without --pilot.');
} else {
  await runEnrich(args.stageDir, draftDir, complete, nowIso);
}
