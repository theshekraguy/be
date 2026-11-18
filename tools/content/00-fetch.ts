import { join } from 'node:path';
import { resolveStagePaths } from './src/args.js';
import { fetchAll } from './src/fetch.js';
import { fetchReportPath } from './src/run.js';

const root = import.meta.dirname;
const paths = resolveStagePaths(process.argv.slice(2), {
  rawDir: join(root, '.cache', 'raw'),
  stageDir: join(root, 'out', 'stage'),
});

await fetchAll({
  rawDir: paths.rawDir,
  reportPath: fetchReportPath(paths.stageDir),
});
