import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { RAW } from '../sources.js';
import { runJoin, runNormalise } from '../run.js';
import { workbook } from './mini-xlsx.js';
import { withTempDir } from './tmp.js';

describe('runNormalise and runJoin', () => {
  it('writes parsed JSONL and is byte-identical the second time', async () => {
    await withTempDir(async (dir) => {
      const rawDir = join(dir, 'raw');
      const stageDir = join(dir, 'stage');
      await mkdir(rawDir, { recursive: true });
      await writeFile(
        join(rawDir, RAW.ngslStats),
        'Lemma,SFI Rank,SFI,Adjusted Frequency per Million (U)\nalpha,1,1,1\n',
      );
      await writeFile(join(rawDir, RAW.ngslSupp), 'beta,betas\n');
      await writeFile(
        join(rawDir, RAW.cefrjVocab),
        'headword,pos,CEFR,CoreInventory 1,CoreInventory 2,Threshold\nalpha,noun,A1,,,\ngamma,verb,A2,,,\n',
      );
      await writeFile(join(rawDir, RAW.cmudict), 'alpha AH0 L F AH0\nbeta B EY1 T AH0\n');
      await writeFile(
        join(rawDir, RAW.ngslDefs),
        workbook([
          ['A title row, not the header'],
          ['Word', 'Definitons'],
          ['alpha', 'a made up gloss'],
        ]),
      );

      const log = vi.fn();
      await runNormalise(rawDir, stageDir, log);
      expect(log.mock.calls.map((call) => String(call[0]))).toEqual([
        'ngsl: in=1 out=1 rejected=0',
        'ngsl-supp: in=1 out=1 rejected=0',
        'ngsl-defs: in=1 out=1 rejected=0',
        'cefrj: in=2 out=2 rejected=0',
        'cmudict: in=2 out=2 rejected=0',
      ]);
      const first = await snapshot(stageDir);
      await runNormalise(rawDir, stageDir, log);
      expect(await snapshot(stageDir)).toEqual(first);

      const ngsl = await readFile(join(stageDir, 'ngsl.jsonl'), 'utf8');
      expect(ngsl).toBe('{"lemma":"alpha","sfiRank":1}\n');

      const quiet = vi.spyOn(console, 'log').mockImplementation(() => undefined);
      await runNormalise(rawDir, stageDir);
      quiet.mockRestore();

      await runJoin(stageDir, log);
      const joined = await snapshot(stageDir);
      await runJoin(stageDir, log);
      expect(await snapshot(stageDir)).toEqual(joined);

      const lexicon = (await readFile(join(stageDir, 'lexicon.jsonl'), 'utf8')).trim().split('\n');
      expect(
        lexicon.map((line) => JSON.parse(line) as { lemma: string }).map((row) => row.lemma),
      ).toEqual(['alpha', 'beta', 'gamma']);
      const alpha = JSON.parse(lexicon[0] ?? '{}') as {
        syllabification: null;
        defSimpleEn: string;
      };
      expect(alpha.defSimpleEn).toBe('a made up gloss');
      expect(alpha.syllabification).toBeNull();

      const joinLog = vi.spyOn(console, 'log').mockImplementation(() => undefined);
      await runJoin(stageDir);
      joinLog.mockRestore();
    });
  });
});

async function snapshot(dir: string): Promise<Record<string, string>> {
  const names = [
    'ngsl.jsonl',
    'ngsl.report.json',
    'ngsl-supp.jsonl',
    'ngsl-supp.report.json',
    'ngsl-defs.jsonl',
    'ngsl-defs.report.json',
    'cefrj.jsonl',
    'cefrj.report.json',
    'cmudict.jsonl',
    'cmudict.report.json',
    'lexicon.jsonl',
    'join.report.json',
  ];
  const hashes: Record<string, string> = {};
  for (const name of names) {
    try {
      const bytes = await readFile(join(dir, name));
      hashes[name] = createHash('sha256').update(bytes).digest('hex');
    } catch {
      hashes[name] = 'missing';
    }
  }
  return hashes;
}
