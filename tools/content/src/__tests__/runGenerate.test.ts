import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { PROMPT_VERSION } from '../enrich.js';
import { generatedExerciseSchema } from '../generate.js';
import { parseJsonl, serialiseJsonl } from '../io.js';
import { runGenerate } from '../run.js';
import { bazaar } from './words.js';
import { withTempDir } from './tmp.js';

describe('runGenerate', () => {
  it('writes schema-valid rows and a report, byte-identical on rerun', async () => {
    await withTempDir(async (dir) => {
      const stageDir = join(dir, 'stage');
      const draftDir = join(dir, 'draft');
      const finalDir = join(dir, 'final');
      await mkdir(stageDir, { recursive: true });
      await mkdir(draftDir, { recursive: true });
      const words = bazaar();
      await writeFile(
        join(stageDir, 'mvp-words.jsonl'),
        serialiseJsonl(words.map(({ senses: _s, review: _r, ...selected }) => selected)),
      );
      await writeFile(
        join(draftDir, 'enriched.jsonl'),
        serialiseJsonl(
          words.slice(1).map((w) => ({
            lemma: w.lemma,
            senses: w.senses,
            model: 'test-model',
            promptVersion: PROMPT_VERSION,
            timestamp: '2026-12-04T00:00:00.000Z',
            inputTokens: 1,
            outputTokens: 1,
          })),
        ),
      );

      const log = vi.fn();
      const report = await runGenerate(stageDir, draftDir, finalDir, {}, log);
      expect(report.records).toMatchObject({ selected: 11, records: 10, notEnriched: 1 });
      expect(String(log.mock.calls[0]?.[0])).toMatch(
        /^generate-ex: source=draft words=10 senses=10 items=\d+/,
      );

      const out = await readFile(join(finalDir, 'exercises.jsonl'), 'utf8');
      const rows = parseJsonl(out);
      expect(rows.length).toBe(report.generate.items);
      for (const row of rows) expect(generatedExerciseSchema.safeParse(row).success).toBe(true);
      const reportFile = await readFile(join(stageDir, 'generate-ex.report.json'), 'utf8');
      expect(JSON.parse(reportFile)).toEqual(report);

      const quiet = vi.spyOn(console, 'log').mockImplementation(() => undefined);
      await runGenerate(stageDir, draftDir, finalDir);
      quiet.mockRestore();
      expect(await readFile(join(finalDir, 'exercises.jsonl'), 'utf8')).toBe(out);
      expect(await readFile(join(stageDir, 'generate-ex.report.json'), 'utf8')).toBe(reportFile);
    });
  });

  it('runs with no enrichment yet, writing nothing but a report', async () => {
    await withTempDir(async (dir) => {
      const stageDir = join(dir, 'stage');
      await mkdir(stageDir, { recursive: true });
      await writeFile(join(stageDir, 'mvp-words.jsonl'), '');
      const report = await runGenerate(
        stageDir,
        join(dir, 'draft'),
        join(dir, 'final'),
        {},
        vi.fn(),
      );
      expect(report.generate.items).toBe(0);
      expect(await readFile(join(dir, 'final', 'exercises.jsonl'), 'utf8')).toBe('');
    });
  });
});
