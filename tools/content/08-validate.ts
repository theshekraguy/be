import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { resolveStagePaths } from './src/args.js';
import { FORBIDDEN_TERMS_FILE } from './src/constants.js';
import { runValidate } from './src/run.js';
import { parseTermList } from './src/validate.js';

const root = import.meta.dirname;
const paths = resolveStagePaths(process.argv.slice(2), {
  rawDir: join(root, '.cache', 'raw'),
  stageDir: join(root, 'out', 'stage'),
});

// A missing list is not an error here: the forbidden-term rule itself fails (`21 §13` CSQ12).
let terms: string[] = [];
try {
  terms = parseTermList(await readFile(join(root, FORBIDDEN_TERMS_FILE), 'utf8'));
} catch {
  terms = [];
}

// `21 §9`: blocking. No audio is wired until T-015, so the audio rule fails every word.
const report = await runValidate(
  paths.stageDir,
  join(root, 'data', 'draft'),
  join(root, 'data', 'final'),
  { forbiddenTerms: terms },
);
if (!report.validate.passed) process.exitCode = 1;
