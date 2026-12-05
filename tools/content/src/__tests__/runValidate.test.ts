import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { PROMPT_VERSION } from '../enrich.js';
import { serialiseJsonl } from '../io.js';
import { runGenerate, runValidate } from '../run.js';
import { bazaar } from './words.js';
import { withTempDir } from './tmp.js';

async function stage(
  dir: string,
): Promise<{ stageDir: string; draftDir: string; finalDir: string }> {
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
      words.map((w) => ({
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
  return { stageDir, draftDir, finalDir };
}

describe('runValidate', () => {
  it('fails unreviewed drafts and writes a byte-stable report', async () => {
    await withTempDir(async (dir) => {
      const { stageDir, draftDir, finalDir } = await stage(dir);
      await runGenerate(stageDir, draftDir, finalDir, {}, vi.fn());
      const log = vi.fn();
      const report = await runValidate(
        stageDir,
        draftDir,
        finalDir,
        { forbiddenTerms: ['x'] },
        log,
      );
      expect(report.records).toMatchObject({ selected: 11, records: 11, notEnriched: 0 });
      expect(report.validate.passed).toBe(false);
      expect(report.validate.rules.reviewed.failures).toBe(11);
      expect(report.validate.rules['answer-key-sane'].failures).toBe(0);
      expect(report.validate.rules['distractors-not-valid'].failures).toBe(0);
      expect(String(log.mock.calls[0]?.[0])).toMatch(
        /^validate: FAIL source=draft words=11 exercises=\d+ .*reviewed=11/,
      );
      const file = await readFile(join(stageDir, 'validate.report.json'), 'utf8');
      expect(JSON.parse(file)).toEqual(report);

      const quiet = vi.spyOn(console, 'log').mockImplementation(() => undefined);
      await runValidate(stageDir, draftDir, finalDir, { forbiddenTerms: ['x'] });
      quiet.mockRestore();
      expect(await readFile(join(stageDir, 'validate.report.json'), 'utf8')).toBe(file);
    });
  });

  it('logs PASS with nothing to check', async () => {
    await withTempDir(async (dir) => {
      const stageDir = join(dir, 'stage');
      const finalDir = join(dir, 'final');
      await mkdir(stageDir, { recursive: true });
      await mkdir(finalDir, { recursive: true });
      await writeFile(join(stageDir, 'mvp-words.jsonl'), '');
      await writeFile(join(finalDir, 'exercises.jsonl'), '');
      const log = vi.fn();
      const report = await runValidate(
        stageDir,
        join(dir, 'draft'),
        finalDir,
        { forbiddenTerms: ['x'] },
        log,
      );
      expect(report.validate.passed).toBe(true);
      expect(log).toHaveBeenCalledWith(
        'validate: PASS source=draft words=0 exercises=0 notEnriched=0',
      );
    });
  });

  it('throws when stage 7 has not run', async () => {
    await withTempDir(async (dir) => {
      const { stageDir, draftDir, finalDir } = await stage(dir);
      await expect(runValidate(stageDir, draftDir, finalDir, {}, vi.fn())).rejects.toThrow();
    });
  });
});
