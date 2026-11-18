import { join } from 'node:path';
import { resolveStagePaths } from './src/args.js';
import { runJoin } from './src/run.js';

const root = import.meta.dirname;
const paths = resolveStagePaths(process.argv.slice(2), {
  rawDir: join(root, '.cache', 'raw'),
  stageDir: join(root, 'out', 'stage'),
});

await runJoin(paths.stageDir);
