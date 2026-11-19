import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import {
  ENRICH_PROMPT,
  PROMPT_VERSION,
  enrichWord,
  parseEnrichment,
  planEnrichment,
  renderPrompt,
  type CompleteFn,
} from '../enrich.js';
import { serialiseJsonl } from '../io.js';
import { runEnrich } from '../run.js';
import type { SelectedWord } from '../schema.js';
import { withTempDir } from './tmp.js';

const NOW = '2026-11-19T06:00:00.000Z';
const nowIso = (): string => NOW;

function word(lemma: string, def: string | null = 'a simple meaning'): SelectedWord {
  return {
    lemma,
    pos: ['noun'],
    frequencyRank: 1,
    ngslRank: 1,
    cefrjLevel: 'A1',
    defSimpleEn: def,
    ipaUs: null,
    stressPattern: null,
    syllabification: null,
    source: 'spine',
    packs: [],
    needsDefinition: def === null,
  };
}

const SENSE = {
  pos: 'noun',
  glossBn: ['দাম'],
  examples: [
    { en: 'The price of rice is high.', bn: 'চালের দাম বেশি।' },
    { en: 'What is the price?', bn: 'দাম কত?' },
  ],
  collocations: ['low price'],
  mnemonic: { needed: false, technique: 'direct_map', candidates: ['প্রাইস — একটাই টিপ।'] },
  bdErrorNote: null,
};
const GOOD = JSON.stringify({ senses: [SENSE] });

const reply = (text: string) => ({ text, model: 'test-model', inputTokens: 10, outputTokens: 20 });

describe('renderPrompt', () => {
  it('fills every placeholder and keeps the rest of the prompt verbatim', () => {
    const p = renderPrompt(word('price'));
    expect(p).toContain('WORD: price');
    expect(p).toContain('CEFR LEVEL: A1');
    expect(p).toContain('do not contradict it): a simple meaning');
    expect(p).not.toMatch(/\{\{\w+\}\}/);
    expect(p.length).toBeGreaterThan(ENRICH_PROMPT.length - 60);
  });

  it('refuses a word with no definition (CSQ7)', () => {
    expect(() => renderPrompt(word('haggle', null))).toThrow(/no definition/);
  });
});

describe('parseEnrichment', () => {
  it('accepts the prompt schema', () => {
    expect(parseEnrichment(GOOD).ok).toBe(true);
  });

  it('rejects a fence or prose as invalid JSON', () => {
    expect(parseEnrichment('```json\n' + GOOD + '\n```')).toMatchObject({
      ok: false,
      reason: 'invalid-json',
    });
  });

  it('holds the mnemonic rules: three candidates when needed, one tip for direct_map', () => {
    const needed = { ...SENSE, mnemonic: { needed: true, technique: 'story', candidates: ['a'] } };
    const tip = { ...SENSE, mnemonic: { needed: false, technique: 'story', candidates: ['a'] } };
    expect(parseEnrichment(JSON.stringify({ senses: [needed] }))).toMatchObject({
      ok: false,
      reason: 'schema',
    });
    expect(parseEnrichment(JSON.stringify({ senses: [tip] })).ok).toBe(false);
    const three = { ...needed, mnemonic: { ...needed.mnemonic, candidates: ['a', 'b', 'c'] } };
    expect(parseEnrichment(JSON.stringify({ senses: [three] })).ok).toBe(true);
  });

  it('requires exactly two examples', () => {
    const one = { ...SENSE, examples: [SENSE.examples[0]] };
    expect(parseEnrichment(JSON.stringify({ senses: [one] })).ok).toBe(false);
  });
});

describe('enrichWord', () => {
  it('records model, prompt version, timestamp and tokens on the row', async () => {
    const complete: CompleteFn = vi.fn(async () => reply(GOOD));
    const r = await enrichWord(word('price'), complete, nowIso);
    expect(r).toEqual({
      row: {
        lemma: 'price',
        senses: [SENSE],
        model: 'test-model',
        promptVersion: PROMPT_VERSION,
        timestamp: NOW,
        inputTokens: 10,
        outputTokens: 20,
      },
    });
    expect(complete).toHaveBeenCalledWith(expect.stringContaining('WORD: price'), {
      temperature: 0.4,
    });
  });

  it('retries once, then succeeds', async () => {
    const complete = vi
      .fn<CompleteFn>()
      .mockResolvedValueOnce(reply('nope'))
      .mockResolvedValueOnce(reply(GOOD));
    expect(await enrichWord(word('price'), complete, nowIso)).toHaveProperty('row');
    expect(complete).toHaveBeenCalledTimes(2);
  });

  it('quarantines after two failures, with the last reason, and never tries a third time', async () => {
    const complete = vi
      .fn<CompleteFn>()
      .mockRejectedValueOnce(new TypeError('boom'))
      .mockResolvedValueOnce(reply('{"senses": []}'));
    const r = await enrichWord(word('price'), complete, nowIso);
    expect(r).toMatchObject({ failed: { lemma: 'price', reason: 'schema' } });
    expect(complete).toHaveBeenCalledTimes(2);
  });

  it('records a call failure by error name only', async () => {
    const complete = vi.fn<CompleteFn>().mockRejectedValue(new TypeError('secret url'));
    const r = await enrichWord(word('price'), complete, nowIso);
    expect(r).toMatchObject({ failed: { reason: 'call-failed', issues: ['TypeError'] } });
  });
});

describe('planEnrichment', () => {
  it('skips lemmas done at this prompt version and holds words with no definition', () => {
    const plan = planEnrichment(
      [word('price'), word('cost'), word('haggle', null), word('cheap')],
      [
        { lemma: 'price', promptVersion: PROMPT_VERSION },
        { lemma: 'cost', promptVersion: 'enrich-v0' },
      ],
    );
    expect(plan.todo.map((w) => w.lemma)).toEqual(['cost', 'cheap']);
    expect(plan.skippedDone).toBe(1);
    expect(plan.heldNoDefinition).toEqual(['haggle']);
  });
});

describe('runEnrich', () => {
  it('batches, writes enriched + failed, and resumes by lemma', async () => {
    await withTempDir(async (dir) => {
      const stageDir = join(dir, 'stage');
      const draftDir = join(dir, 'draft');
      await mkdir(stageDir, { recursive: true });
      const words = [
        ...Array.from({ length: 25 }, (_, i) => word(`w${String.fromCharCode(97 + i)}`)),
        word('bad'),
        word('nodef', null),
      ];
      await writeFile(join(stageDir, 'mvp-words.jsonl'), serialiseJsonl(words));

      const complete: CompleteFn = vi.fn(async (prompt: string) =>
        reply(prompt.includes('WORD: bad\n') ? 'not json' : GOOD),
      );
      const log = vi.fn();
      const report = await runEnrich(stageDir, draftDir, complete, nowIso, log);
      expect(report).toMatchObject({
        selected: 27,
        enriched: 25,
        failed: 1,
        heldNoDefinition: ['nodef'],
        inputTokens: 250,
        outputTokens: 500,
      });
      // 26 sendable words → two batches of 20 + 6.
      expect(log.mock.calls.map((c) => String(c[0]))).toContain('enrich: 20/26');
      const enriched = (await readFile(join(draftDir, 'enriched.jsonl'), 'utf8'))
        .trim()
        .split('\n');
      expect(enriched).toHaveLength(25);
      const failed = await readFile(join(draftDir, 'failed.jsonl'), 'utf8');
      expect(failed).toContain('"lemma":"bad"');

      const again = vi.fn<CompleteFn>(async () => reply(GOOD));
      const second = await runEnrich(stageDir, draftDir, again, nowIso, log);
      // Only the quarantined word is retried; nothing done is sent again.
      expect(again).toHaveBeenCalledTimes(1);
      expect(second).toMatchObject({ skippedDone: 25, enriched: 1, failed: 0 });
      const saved = JSON.parse(await readFile(join(draftDir, 'enrich.report.json'), 'utf8'));
      expect(saved).toEqual(second);
    });
  });
});
