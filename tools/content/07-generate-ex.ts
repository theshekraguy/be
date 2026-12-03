import { join } from 'node:path';
import { resolveStagePaths } from './src/args.js';
import { runGenerate } from './src/run.js';

const root = import.meta.dirname;
const paths = resolveStagePaths(process.argv.slice(2), {
  rawDir: join(root, '.cache', 'raw'),
  stageDir: join(root, 'out', 'stage'),
});

// No error corpus file and no audio yet: `13 §5` is seeded by T-018, audio is T-015.
// Both generators skip with a counted reason until then.
await runGenerate(paths.stageDir, join(root, 'data', 'draft'), join(root, 'data', 'final'));
