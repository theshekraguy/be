import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import {
  ENRICH_PROMPT,
  PROMPT_VERSION,
  WORD_FAMILY_MAX,
  enrichedRowSchema,
  parseFamilyEntry,
  EnrichStop,
  ReportableCallError,
  enrichWord,
  limitRequests,
  parseEnrichment,
  planEnrichment,
  renderPrompt,
  type CompleteFn,
} from '../enrich.js';
import { serialiseJsonl } from '../io.js';
import { runEnrich, runEnrichPilot } from '../run.js';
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
const FAMILY = ['prices (noun)', 'priced (verb)'];
const GOOD = JSON.stringify({ senses: [SENSE], wordFamily: FAMILY });
const withFamily = (wordFamily: unknown) => JSON.stringify({ senses: [SENSE], wordFamily });

const reply = (text: string) => ({ text, model: 'test-model', inputTokens: 10, outputTokens: 20 });

describe('ENRICH_PROMPT', () => {
  it('is the prompt in docs/21 §6, character for character', async () => {
    const doc = await readFile(
      join(import.meta.dirname, '..', '..', '..', '..', 'docs', '21-CONTENT-SOURCING.md'),
      'utf8',
    );
    const m = /export const ENRICH_PROMPT = `([^`]*)`;/u.exec(doc.replace(/\r\n/g, '\n'));
    expect(m?.[1]).toBe(ENRICH_PROMPT);
  });

  it('asks for the word family and states its cap (CSQ11)', () => {
    expect(ENRICH_PROMPT).toContain('"wordFamily": [');
    expect(ENRICH_PROMPT).toContain(`At most ${WORD_FAMILY_MAX}.`);
    expect(PROMPT_VERSION).toBe('enrich-v2');
  });

  it('still reads an enrich-v1 row, which has no family, as an empty one', () => {
    const v1 = {
      lemma: 'price',
      senses: [SENSE],
      model: 'm',
      promptVersion: 'enrich-v1',
      timestamp: NOW,
      inputTokens: 1,
      outputTokens: 1,
    };
    expect(enrichedRowSchema.parse(v1).wordFamily).toEqual([]);
  });
});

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
    expect(parseEnrichment(JSON.stringify({ senses: [needed], wordFamily: [] }))).toMatchObject({
      ok: false,
      reason: 'schema',
    });
    expect(parseEnrichment(JSON.stringify({ senses: [tip], wordFamily: [] })).ok).toBe(false);
    const three = { ...needed, mnemonic: { ...needed.mnemonic, candidates: ['a', 'b', 'c'] } };
    expect(parseEnrichment(JSON.stringify({ senses: [three], wordFamily: [] })).ok).toBe(true);
  });

  it('rejects Bangla text holding letters from another script (the pilot Tamil gloss)', () => {
    const tamil = { ...SENSE, glossBn: ['নৌকা', 'படিয়া'] };
    expect(parseEnrichment(JSON.stringify({ senses: [tamil], wordFamily: [] }))).toMatchObject({
      ok: false,
      reason: 'schema',
      issues: ['senses.0.glossBn.1: letters from another script'],
    });
    const hindi = { ...SENSE, examples: [SENSE.examples[0], { en: 'x', bn: 'দাম कत?' }] };
    expect(parseEnrichment(JSON.stringify({ senses: [hindi], wordFamily: [] })).ok).toBe(false);
  });

  it('allows English words and IPA marks inside Bangla text', () => {
    const tip = {
      ...SENSE,
      mnemonic: {
        needed: false,
        technique: 'direct_map',
        candidates: ["নার্স — /ˈnɜːrs/, 'নার্স' (nurse)।"],
      },
    };
    expect(parseEnrichment(JSON.stringify({ senses: [tip], wordFamily: [] })).ok).toBe(true);
  });

  it('requires exactly two examples', () => {
    const one = { ...SENSE, examples: [SENSE.examples[0]] };
    expect(parseEnrichment(JSON.stringify({ senses: [one], wordFamily: [] })).ok).toBe(false);
  });

  it('requires a word family of "form (pos)" entries, at most eight, no form twice (CSQ11)', () => {
    expect(parseEnrichment(JSON.stringify({ senses: [SENSE] }))).toMatchObject({ ok: false });
    expect(parseEnrichment(withFamily([])).ok).toBe(true);
    expect(parseEnrichment(withFamily(['price tag (noun)'])).ok).toBe(true);
    for (const bad of ['prices', 'prices (n)', 'prices (noun) ', ' (noun)', 'prices(noun)']) {
      expect(parseEnrichment(withFamily([bad])), bad).toMatchObject({
        ok: false,
        reason: 'schema',
      });
    }
    expect(parseEnrichment(withFamily(['Prices (noun)', 'prices (verb)'])).ok).toBe(false);
    const nine = Array.from({ length: WORD_FAMILY_MAX + 1 }, (_, i) => `f${i} (noun)`);
    expect(parseEnrichment(withFamily(nine)).ok).toBe(false);
    expect(parseEnrichment(withFamily(nine.slice(1))).ok).toBe(true);
  });

  it('refuses a family that lists the word itself, given the lemma', () => {
    const self = withFamily(['Price (verb)', 'prices (noun)']);
    expect(parseEnrichment(self).ok).toBe(true);
    expect(parseEnrichment(self, 'price')).toEqual({
      ok: false,
      reason: 'schema',
      issues: ['wordFamily.0: the word itself'],
    });
  });

  it('splits a family entry into form and part of speech', () => {
    expect(parseFamilyEntry('per kilo (adv)')).toEqual({ form: 'per kilo', pos: 'adv' });
    expect(parseFamilyEntry('kilos')).toBeNull();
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
        wordFamily: FAMILY,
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

  it("records a reportable call failure's reason, so a failed run can be diagnosed", async () => {
    const complete = vi
      .fn<CompleteFn>()
      .mockRejectedValue(new ReportableCallError('HTTP 400 5006 bad input'));
    const r = await enrichWord(word('price'), complete, nowIso);
    expect(r).toMatchObject({
      failed: { reason: 'call-failed', issues: ['Error: HTTP 400 5006 bad input'] },
    });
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

describe('limitRequests', () => {
  it('lets exactly max calls through, even when started together, then stops', async () => {
    const inner = vi.fn<CompleteFn>(async () => reply(GOOD));
    const limited = limitRequests(inner, 3);
    const results = await Promise.allSettled(
      Array.from({ length: 5 }, async () => limited('p', { temperature: 0.4 })),
    );
    expect(inner).toHaveBeenCalledTimes(3);
    const stops = results.filter((r) => r.status === 'rejected');
    expect(stops).toHaveLength(2);
    expect(stops[0]).toMatchObject({ reason: { reason: 'max-requests' } });
  });
});

describe('enrichWord and a stop', () => {
  it('leaves the word undone, not quarantined, even after a first failed try', async () => {
    const complete = vi
      .fn<CompleteFn>()
      .mockResolvedValueOnce(reply('nope'))
      .mockRejectedValueOnce(new EnrichStop('daily-limit', 'HTTP 429 3036'));
    expect(await enrichWord(word('price'), complete, nowIso)).toEqual({
      stopped: { lemma: 'price', reason: 'daily-limit', detail: 'HTTP 429 3036' },
    });
  });

  it('records the provider beside the model when the adapter gives one', async () => {
    const complete = vi.fn<CompleteFn>(async () => ({ ...reply(GOOD), provider: 'acme-ai' }));
    const r = await enrichWord(word('price'), complete, nowIso);
    expect(r).toMatchObject({ row: { model: 'test-model', provider: 'acme-ai' } });
    if ('row' in r) expect(enrichedRowSchema.parse(r.row).provider).toBe('acme-ai');
  });
});

describe('runEnrich under a request budget', () => {
  it('stops at the cap, saves what finished, and the next run resumes the rest', async () => {
    await withTempDir(async (dir) => {
      const stageDir = join(dir, 'stage');
      const draftDir = join(dir, 'draft');
      await mkdir(stageDir, { recursive: true });
      const words = Array.from({ length: 30 }, (_, i) => word(`w${String(i).padStart(2, '0')}`));
      await writeFile(join(stageDir, 'mvp-words.jsonl'), serialiseJsonl(words));

      const first = vi.fn<CompleteFn>(async () => reply(GOOD));
      const log = vi.fn();
      const report = await runEnrich(stageDir, draftDir, limitRequests(first, 25), nowIso, log);
      // Batch 1: 20 words. Batch 2: 5 more, then the cap — the run ends there.
      expect(first).toHaveBeenCalledTimes(25);
      expect(report).toMatchObject({
        enriched: 25,
        failed: 0,
        stopped: 'max-requests',
        remaining: 5,
      });
      expect(log.mock.calls.map((c) => String(c[0]))).toContain(
        'enrich: stopped (max-requests: 25 requests used); 5 words left for the next run',
      );
      expect(await readFile(join(draftDir, 'failed.jsonl'), 'utf8')).toBe('');

      const second = vi.fn<CompleteFn>(async () => reply(GOOD));
      const again = await runEnrich(stageDir, draftDir, limitRequests(second, 25), nowIso, log);
      expect(second).toHaveBeenCalledTimes(5);
      expect(again).toMatchObject({ skippedDone: 25, enriched: 5, stopped: null, remaining: 0 });
    });
  });
});

describe('runEnrichPilot', () => {
  it('enriches only the sample, into its own folder, and writes the review sheet', async () => {
    await withTempDir(async (dir) => {
      const stageDir = join(dir, 'stage');
      const pilotDir = join(dir, 'draft', 'pilot');
      await mkdir(stageDir, { recursive: true });
      const words = Array.from({ length: 50 }, (_, i) => word(`p${String(i).padStart(2, '0')}`));
      await writeFile(join(stageDir, 'mvp-words.jsonl'), serialiseJsonl(words));
      const complete = vi.fn<CompleteFn>(async (prompt: string) =>
        reply(prompt.includes('WORD: p07\n') ? 'not json' : GOOD),
      );
      const { report, sheetPath } = await runEnrichPilot(
        stageDir,
        pilotDir,
        6,
        complete,
        nowIso,
        vi.fn(),
      );
      expect(report.selected).toBe(6);
      expect(report.enriched + report.failed).toBe(6);
      expect(sheetPath).toBe(join(pilotDir, 'review-sheet.md'));
      const sheet = await readFile(sheetPath, 'utf8');
      expect(sheet).toContain('# Enrichment pilot — review sheet');
      expect(sheet.match(/^## /gmu)).toHaveLength(6);
      expect(sheet).toContain('দাম');
      expect(sheet).toContain('Word family: prices (noun), priced (verb)');
      // Nothing written to the full batch's files.
      await expect(readFile(join(dir, 'draft', 'enriched.jsonl'), 'utf8')).rejects.toThrow();
    });
  });
});
