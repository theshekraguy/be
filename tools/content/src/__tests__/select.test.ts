import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { MVP_BD_SIZE, MVP_SPINE_SIZE } from '../constants.js';
import { serialiseJsonl } from '../io.js';
import { runSelect } from '../run.js';
import type { CefrjLevel, LexiconRow } from '../schema.js';
import { bandPackOf, isBandPack, orderPacks, parsePack, selectMvpWords } from '../select.js';
import { withTempDir } from './tmp.js';

function row(
  lemma: string,
  level: CefrjLevel | null,
  rank: number | null,
  def: string | null = 'a gloss',
): LexiconRow {
  return {
    lemma,
    pos: level === null ? [] : ['noun'],
    frequencyRank: rank,
    ngslRank: rank,
    cefrjLevel: level,
    defSimpleEn: def,
    ipaUs: '/x/',
    stressPattern: '1',
    syllabification: null,
  };
}

/** `n` distinct lowercase lemmas: `aa`, `ab`, … — all pass the `21 §5` lemma filter. */
function lemmas(n: number, prefix = ''): string[] {
  return Array.from({ length: n }, (_, i) => {
    const a = String.fromCharCode(97 + Math.floor(i / 676));
    const b = String.fromCharCode(97 + (Math.floor(i / 26) % 26));
    const c = String.fromCharCode(97 + (i % 26));
    return `${prefix}${a}${b}${c}`;
  });
}

describe('parsePack', () => {
  it('drops comments and blanks, lowercases and collapses spacing', () => {
    expect(parsePack('01', '# header\nBazaar\n\n  per   Kilo  # inline\r\nprice\n').lemmas).toEqual(
      ['bazaar', 'per kilo', 'price'],
    );
  });
});

describe('orderPacks', () => {
  it('puts the priority packs first, then the rest by number', () => {
    const ids = orderPacks(['05', '18', '03', '02', '01'].map((id) => ({ id, lemmas: [] }))).map(
      (p) => p.id,
    );
    expect(ids).toEqual(['01', '02', '18', '03', '05']);
  });
});

describe('selectMvpWords — 21 §5', () => {
  it('takes A1 before A2, each by frequency, and only rows with a definition', () => {
    const { words, report } = selectMvpWords(
      [
        row('second', 'A2', 1),
        row('cat', 'A1', 30),
        row('dog', 'A1', 10),
        row('nodef', 'A1', 1, null),
        row('b1word', 'B1', 2),
        row('x', 'A1', 3),
        row('Caps', 'A1', 4),
        row('two words', 'A1', 5),
        row('unranked', 'A1', null),
      ],
      [],
    );
    expect(words.map((w) => w.lemma)).toEqual(['dog', 'cat', 'unranked', 'second']);
    expect(words.every((w) => w.source === 'spine' && !w.needsDefinition)).toBe(true);
    expect(report.spine).toEqual({ a1: 3, a2: 1 });
  });

  it('caps the spine at 1,100 and BD at 400, cutting non-priority packs first', () => {
    const rows = lemmas(1200).map((l, i) => row(l, 'A1', i + 1));
    const priority = lemmas(300, 'p');
    const other = lemmas(300, 'q');
    const { words, report } = selectMvpWords(rows, [
      { id: '07', lemmas: other },
      { id: '18', lemmas: priority },
    ]);
    expect(words.filter((w) => w.source === 'spine')).toHaveLength(MVP_SPINE_SIZE);
    expect(words.filter((w) => w.source === 'bd')).toHaveLength(MVP_BD_SIZE);
    expect(words).toHaveLength(MVP_SPINE_SIZE + MVP_BD_SIZE);
    // Every priority lemma survives; the cut falls on pack 07.
    const kept = new Set(words.map((w) => w.lemma));
    expect(priority.every((l) => kept.has(l))).toBe(true);
    expect(report.bd.overCap).toEqual(other.slice(MVP_BD_SIZE - priority.length));
  });

  it('keeps a pack lemma already in the spine once, as spine, with its packs', () => {
    const { words, report } = selectMvpWords(
      [row('price', 'A1', 1), row('market', 'A2', 2)],
      [
        { id: '01', lemmas: ['price', 'haggle', 'price'] },
        { id: '02', lemmas: ['price', 'rickshaw'] },
      ],
    );
    expect(words.map((w) => [w.lemma, w.source, w.packs])).toEqual([
      ['price', 'spine', ['01', '02', 'beginner-core']],
      ['market', 'spine', ['beginner-core']],
      ['haggle', 'bd', ['01']],
      ['rickshaw', 'bd', ['02']],
    ]);
    expect(report.bd).toMatchObject({ listed: 3, inSpine: 1, selected: 2 });
  });

  it('puts every spine word in its band pack and no BD word in one (CSQ13)', () => {
    const { words } = selectMvpWords(
      [row('go', 'A1', 1), row('market', 'A2', 2), row('haggle', 'B1', 3)],
      [{ id: '01', lemmas: ['market', 'haggle'] }],
    );
    expect(words.map((w) => [w.lemma, w.packs])).toEqual([
      ['go', ['beginner-core']],
      ['market', ['01', 'beginner-core']],
      ['haggle', ['01']],
    ]);
    expect(words.every((w) => w.packs.length > 0)).toBe(true);
  });

  it('names band packs <band>-core and tells them from themed packs', () => {
    expect(bandPackOf({ lemma: 'go', cefrjLevel: 'A1' })).toBe('beginner-core');
    expect(bandPackOf({ lemma: 'go', cefrjLevel: 'B2' })).toBe('medium-core');
    expect(() => bandPackOf({ lemma: 'go', cefrjLevel: null })).toThrow(/without a level/);
    expect(['beginner-core', 'medium-core', 'advanced-core'].every(isBandPack)).toBe(true);
    expect(['01', 'core', 'beginner', 'beginner-core-2'].some(isBandPack)).toBe(false);
  });

  it('marks a pack lemma needsDefinition only when the lexicon has no usable definition', () => {
    const { words, report } = selectMvpWords(
      [row('bargain', 'B1', 900), row('vendor', null, 1500, null)],
      [{ id: '01', lemmas: ['bargain', 'vendor', 'per kilo'] }],
    );
    const by = new Map(words.map((w) => [w.lemma, w]));
    expect(by.get('bargain')).toMatchObject({ needsDefinition: false, defSimpleEn: 'a gloss' });
    // Known to the lexicon: its IPA is kept even without a definition.
    expect(by.get('vendor')).toMatchObject({ needsDefinition: true, ipaUs: '/x/' });
    expect(by.get('per kilo')).toMatchObject({ needsDefinition: true, ipaUs: null, pos: [] });
    expect(report.bd.needsDefinition).toBe(2);
  });

  it('never selects a lemma twice and is deterministic under input order', () => {
    const rows = lemmas(80).map((l, i) => row(l, i % 2 === 0 ? 'A1' : 'A2', (i * 7) % 50));
    const packs = [
      { id: '02', lemmas: [...lemmas(30), 'auto rickshaw'] },
      { id: '01', lemmas: lemmas(20, 'z') },
    ];
    const a = selectMvpWords(rows, packs).words;
    const b = selectMvpWords([...rows].reverse(), [...packs].reverse()).words;
    expect(new Set(a.map((w) => w.lemma)).size).toBe(a.length);
    expect(b).toEqual(a);
  });
});

describe('runSelect', () => {
  it('reads the lexicon and NN-*.txt packs, writes the stage and report', async () => {
    await withTempDir(async (dir) => {
      const stageDir = join(dir, 'stage');
      const packsDir = join(dir, 'packs');
      await mkdir(stageDir, { recursive: true });
      await mkdir(packsDir, { recursive: true });
      await writeFile(
        join(stageDir, 'lexicon.jsonl'),
        serialiseJsonl([row('price', 'A1', 1), row('go', 'A1', 2)]),
      );
      await writeFile(join(packsDir, '01-bazaar.txt'), '# c\nprice\nhaggle\n');
      await writeFile(join(packsDir, 'README.md'), 'not a pack\n');

      const log = vi.fn();
      const report = await runSelect(stageDir, packsDir, log);
      expect(report.total).toBe(3);
      expect(String(log.mock.calls[0]?.[0])).toBe(
        'select: total=3 a1=2 a2=0 bd=1 needsDefinition=1 overCap=0',
      );
      const out = (await readFile(join(stageDir, 'mvp-words.jsonl'), 'utf8')).trim().split('\n');
      expect(out.map((l) => (JSON.parse(l) as { lemma: string }).lemma)).toEqual([
        'price',
        'go',
        'haggle',
      ]);
      const first = await readFile(join(stageDir, 'mvp-words.jsonl'));
      await runSelect(stageDir, packsDir, log);
      expect(await readFile(join(stageDir, 'mvp-words.jsonl'))).toEqual(first);
      const saved = JSON.parse(await readFile(join(stageDir, 'select.report.json'), 'utf8'));
      expect(saved).toEqual(report);
    });
  });
});
