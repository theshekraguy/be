import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { ApprovedWordRow } from '@boro/db';
import { describe, expect, it, vi } from 'vitest';
import { approvedToRecord, approvedToRecords } from '../exportWords.js';
import { parseJsonl, serialiseJsonl } from '../io.js';
import { runExport, runGenerate, runValidate } from '../run.js';
import type { SelectedWord } from '../schema.js';
import { wordRecordSchema, type WordRecord } from '../word.js';
import { withTempDir } from './tmp.js';
import { word } from './words.js';

const AT = '2026-12-05 08:30:00.123456+00';

function selectedOf(w: WordRecord): SelectedWord {
  const { senses: _s, wordFamily: _f, review: _r, ...selected } = w;
  return selected;
}

/**
 * What `listApprovedWords` returns for a reviewed word: one gloss per sense, examples
 * with their Bangla, candidates oldest first with the pick live.
 */
function approved(lemma: string, opts: Partial<ApprovedWordRow> = {}): ApprovedWordRow {
  return {
    id: `id-${lemma}`,
    lemma,
    pos: ['noun'],
    cefrjLevel: 'A1',
    frequencyRank: 100,
    ngslRank: 100,
    ipaUs: 'ˈtɛst',
    stressPattern: '1',
    syllabification: null,
    wordFamily: [`${lemma}s (noun)`, ''],
    reviewedAt: AT,
    packs: ['01', 'beginner-core'],
    senses: [
      {
        id: `s-${lemma}`,
        ordinal: 1,
        pos: 'noun',
        defSimpleEn: `the meaning of ${lemma}`,
        glossBn: `${lemma}-গ্লস`,
        glossBn2: null,
        bdErrorNote: null,
        collocations: ['', `cheap ${lemma}`],
        examples: [
          { textEn: `I see the ${lemma} today.`, textBn: 'আমি আজ এটা দেখি।' },
          { textEn: `Where is my ${lemma} now?`, textBn: 'এটা এখন কোথায়?' },
        ],
        mnemonics: [
          { technique: 'sound_alike', body: `${lemma} → এক — মানে`, live: false },
          { technique: 'story', body: 'দুই — মানে', live: true },
          { technique: 'sound_alike', body: 'তিন — মানে', live: false },
        ],
      },
    ],
    ...opts,
  };
}

describe('approvedToRecord — CSQ10', () => {
  it('maps a reviewed word to a word record, Postgres winning on every field it stores', () => {
    const selected = selectedOf(word('price', { rank: 7, level: 'A2', packs: ['09'] }));
    const record = wordRecordSchema.parse(approvedToRecord(approved('price'), selected));
    expect(record).toMatchObject({
      lemma: 'price',
      frequencyRank: 100,
      cefrjLevel: 'A1',
      defSimpleEn: 'the meaning of price',
      source: 'spine',
      needsDefinition: false,
      packs: ['01', 'beginner-core'],
      wordFamily: ['prices (noun)'],
      review: { reviewedAt: '2026-12-05T08:30:00.123Z', mnemonicPicks: [1] },
    });
    expect(record.senses[0]).toEqual({
      pos: 'noun',
      glossBn: ['price-গ্লস'],
      examples: [
        { en: 'I see the price today.', bn: 'আমি আজ এটা দেখি।' },
        { en: 'Where is my price now?', bn: 'এটা এখন কোথায়?' },
      ],
      collocations: ['cheap price'],
      // The picked candidate's technique; the three stay in the editor's order.
      mnemonic: {
        needed: true,
        technique: 'story',
        candidates: ['price → এক — মানে', 'দুই — মানে', 'তিন — মানে'],
      },
      bdErrorNote: null,
    });
  });

  it('keeps a direct_map tip as not needed, and a sense with no pick as null', () => {
    const tip = approved('bus', {
      senses: [
        {
          ...approved('bus').senses[0]!,
          mnemonics: [{ technique: 'direct_map', body: 'বাস — একটাই টিপ।', live: false }],
        },
      ],
    });
    const record = wordRecordSchema.parse(approvedToRecord(tip, selectedOf(word('bus'))));
    expect(record.senses[0]?.mnemonic).toEqual({
      needed: false,
      technique: 'direct_map',
      candidates: ['বাস — একটাই টিপ।'],
    });
    expect(record.review?.mnemonicPicks).toEqual([null]);
  });

  it('exports both glosses in order and the BD-error note (DBQ12 (c), (d))', () => {
    const both = approved('reluctant', {
      senses: [
        {
          ...approved('reluctant').senses[0]!,
          glossBn: 'অনিচ্ছুক',
          glossBn2: 'রাজি নয়',
          bdErrorNote: 'অনেকে বলে reluctant for — ঠিক হলো reluctant to।',
        },
      ],
    });
    const record = wordRecordSchema.parse(approvedToRecord(both, selectedOf(word('reluctant'))));
    expect(record.senses[0]?.glossBn).toEqual(['অনিচ্ছুক', 'রাজি নয়']);
    expect(record.senses[0]?.bdErrorNote).toBe('অনেকে বলে reluctant for — ঠিক হলো reluctant to।');
  });
});

describe('approvedToRecords — CSQ10', () => {
  it('writes only selected, valid words, sorted, and reports the rest', () => {
    const noBangla = approved('fish', {
      senses: [
        {
          ...approved('fish').senses[0]!,
          examples: [
            { textEn: 'A fish.', textBn: null },
            { textEn: 'Two fish.', textBn: 'দুটো মাছ।' },
          ],
        },
      ],
    });
    const noGloss = approved('rice', {
      senses: [{ ...approved('rice').senses[0]!, glossBn: null, glossBn2: null }],
    });
    const selection = ['tea', 'bus', 'fish', 'rice', 'never'].map((l) => selectedOf(word(l)));
    const { records, report } = approvedToRecords(
      [approved('tea'), approved('zz-dev-seed'), approved('bus'), noBangla, noGloss],
      selection,
    );
    expect(records.map((r) => r.lemma)).toEqual(['bus', 'tea']);
    expect(report).toEqual({
      approved: 5,
      exported: 2,
      notSelected: ['zz-dev-seed'],
      invalid: [
        {
          lemma: 'fish',
          issues: ['senses.0.examples.0.bn: Too small: expected string to have >=1 characters'],
        },
        {
          lemma: 'rice',
          issues: ['senses.0.glossBn: Too small: expected array to have >=1 items'],
        },
      ],
      selectedNotApproved: 3,
    });
  });
});

describe('runExport → runGenerate → runValidate', () => {
  it('writes words.jsonl, and stages 7 and 8 then read the reviewed records', async () => {
    await withTempDir(async (dir) => {
      const stageDir = join(dir, 'stage');
      const draftDir = join(dir, 'draft');
      const finalDir = join(dir, 'final');
      await mkdir(stageDir, { recursive: true });
      const lemmas = ['bag', 'bus', 'pen', 'tea', 'cup', 'book'];
      await writeFile(
        join(stageDir, 'mvp-words.jsonl'),
        serialiseJsonl([...lemmas, 'unreviewed'].map((l) => selectedOf(word(l)))),
      );
      // A draft that must be ignored once the reviewed file exists.
      await mkdir(draftDir, { recursive: true });
      await writeFile(join(draftDir, 'enriched.jsonl'), '');

      const log = vi.fn();
      const report = await runExport(
        stageDir,
        finalDir,
        async () => lemmas.map((l, i) => approved(l, { frequencyRank: 100 + i })),
        log,
      );
      expect(report).toMatchObject({ approved: 6, exported: 6, selectedNotApproved: 1 });
      expect(String(log.mock.calls[0]?.[0])).toBe(
        'export: approved=6 exported=6 invalid=0 notSelected=0 selectedNotApproved=1',
      );
      const file = await readFile(join(finalDir, 'words.jsonl'), 'utf8');
      const rows = parseJsonl(file);
      expect(rows.map((r) => wordRecordSchema.parse(r).lemma)).toEqual([...lemmas].sort());
      expect(JSON.parse(await readFile(join(stageDir, 'export.report.json'), 'utf8'))).toEqual(
        report,
      );

      const generated = await runGenerate(stageDir, draftDir, finalDir, {}, vi.fn());
      expect(generated.source).toBe('reviewed');
      expect(generated.records).toMatchObject({ selected: 7, records: 6, notEnriched: 1 });
      expect(generated.generate.generated.mnemonic_recall).toBe(6);

      const validated = await runValidate(
        stageDir,
        draftDir,
        finalDir,
        { forbiddenTerms: ['x'] },
        vi.fn(),
      );
      expect(validated.source).toBe('reviewed');
      expect(validated.validate.rules.reviewed.failures).toBe(0);
      expect(validated.validate.rules['pack-membership'].failures).toBe(0);
      // DBQ12 (d): Postgres holds one gloss per sense, so this rule still fails, truthfully.
      expect(validated.validate.rules['sense-two-glosses'].failures).toBe(6);

      // Rewritten whole: a word un-approved since the last run leaves the file.
      await runExport(stageDir, finalDir, async () => [approved('tea')], vi.fn());
      const again = parseJsonl(await readFile(join(finalDir, 'words.jsonl'), 'utf8'));
      expect(again.map((r) => wordRecordSchema.parse(r).lemma)).toEqual(['tea']);
    });
  });
});
