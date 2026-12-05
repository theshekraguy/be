import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { copy, wordsEmptyStatus, wordsGap } from '../copy';
import { meResponse, problemResponse, renderAdmin, requestUrl } from './render';

const W1 = '01900000-0000-7000-8000-0000000000a1';
const W2 = '01900000-0000-7000-8000-0000000000a2';
const S1 = '01900000-0000-7000-8000-0000000000b1';
const S2 = '01900000-0000-7000-8000-0000000000b2';
const E1 = '01900000-0000-7000-8000-0000000000c1';
const M = [
  '01900000-0000-7000-8000-0000000000d1',
  '01900000-0000-7000-8000-0000000000d2',
  '01900000-0000-7000-8000-0000000000d3',
] as const;
const ADMIN = '01900000-0000-7000-8000-0000000000e1';
const AT = '2026-12-04T06:00:00.000Z';
const SAVED_AT = '2026-12-04T06:00:05.000Z';

afterEach(() => {
  vi.unstubAllGlobals();
});

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function queueItem(id: string, lemma: string): Record<string, unknown> {
  return {
    id,
    lemma,
    pos: ['adj'],
    cefr: 'B2',
    band: 'medium',
    frequencyRank: 1,
    status: 'in_review',
  };
}

function wordJson(
  id: string,
  lemma: string,
  senseId: string,
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    id,
    lemma,
    pos: ['adj'],
    cefr: 'B2',
    band: 'medium',
    frequencyRank: 4211,
    ipaGb: '/rɪˈlʌktənt/',
    ipaUs: null,
    syllabification: 're·luc·tant',
    audioGbId: null,
    audioUsId: null,
    wordFamily: [],
    status: 'in_review',
    updatedAt: AT,
    senses: [
      {
        id: senseId,
        ordinal: 1,
        pos: 'adj',
        defSimpleEn: 'not wanting to do something',
        glossBn: 'অনিচ্ছুক',
        glossBn2: null,
        bdErrorNote: null,
        register: 'neutral',
        collocations: [],
        synonyms: [],
        antonyms: [],
        status: 'draft',
        examples: [
          {
            id: E1,
            ordinal: 1,
            textEn: 'She was reluctant.',
            textBn: null,
            audioId: null,
            status: 'draft',
          },
        ],
        mnemonics: M.map((mid, i) => ({
          id: mid,
          technique: 'sound_alike',
          body: `${lemma} candidate ${i + 1}`,
          bridge: i === 0 ? 'রি-লাক্ট্যান্ট → রিল্যাক্স' : null,
          status: 'draft',
          reviewedBy: null,
          reviewedAt: null,
        })),
      },
    ],
    packs: [{ id: M[0], slug: 'medium-core', packType: 'frequency', status: 'live' }],
    lastReview: null,
    ...overrides,
  };
}

function reviewJson(id: string, status: string, decision: string, note: string | null): Response {
  return json({
    id,
    status,
    updatedAt: SAVED_AT,
    review: { decision, at: SAVED_AT, by: ADMIN, note },
  });
}

interface Call {
  readonly url: string;
  readonly method: string;
  readonly body: unknown;
}

/**
 * The fake API: a two-word queue. `routes` may answer a call first; anything it leaves
 * gets the default — the queue, the word, a saved PATCH, or a review.
 */
function stubApi(
  routes: (call: Call) => Response | undefined = () => undefined,
  queue: readonly Record<string, unknown>[] = [queueItem(W1, 'reluctant'), queueItem(W2, 'eager')],
): Call[] {
  const calls: Call[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = requestUrl(input);
      const method = init?.method ?? 'GET';
      const body = typeof init?.body === 'string' ? (JSON.parse(init.body) as unknown) : null;
      const call = { url, method, body };
      if (url === '/v1/admin/auth/me') return Promise.resolve(meResponse(['content_reviewer']));
      calls.push(call);
      const custom = routes(call);
      if (custom !== undefined) return Promise.resolve(custom);
      if (url.startsWith('/v1/admin/words?')) {
        return Promise.resolve(json({ data: queue, nextCursor: null, total: queue.length }));
      }
      if (url === `/v1/admin/words/${W1}` && method === 'GET') {
        return Promise.resolve(json(wordJson(W1, 'reluctant', S1)));
      }
      if (url === `/v1/admin/words/${W2}` && method === 'GET') {
        return Promise.resolve(json(wordJson(W2, 'eager', S2)));
      }
      if (url === `/v1/admin/words/${W1}` && method === 'PATCH') {
        return Promise.resolve(
          json(
            wordJson(W1, 'reluctant', S1, {
              updatedAt: SAVED_AT,
              senses: [
                {
                  ...(wordJson(W1, 'reluctant', S1)['senses'] as Record<string, unknown>[])[0],
                  glossBn: 'অনিচ্ছুক, রাজি নয়',
                },
              ],
            }),
          ),
        );
      }
      if (url.endsWith('/approve')) return Promise.resolve(reviewJson(W1, 'live', 'approve', null));
      if (url.endsWith('/reject')) return Promise.resolve(reviewJson(W1, 'draft', 'reject', 'x'));
      return Promise.resolve(problemResponse(500, 'INTERNAL'));
    }),
  );
  return calls;
}

const mutations = (calls: readonly Call[]): Call[] => calls.filter((c) => c.method !== 'GET');

function candidate(n: number): HTMLElement {
  return screen.getByRole('button', { name: new RegExp(`^${n} · sound_alike`) });
}

async function firstWord(): Promise<void> {
  expect(await screen.findByRole('heading', { name: 'reluctant' })).toBeTruthy();
}

describe('word editor screen (T-071)', () => {
  it('shows one word whole: fields, candidates side by side, packs, the queue position', async () => {
    stubApi();
    renderAdmin('/words');
    await firstWord();

    expect(screen.getByRole('heading', { name: copy.wordsTitle })).toBeTruthy();
    expect(
      screen.getByText(`${copy.wordsQueue} 1 / 2 · 0 approved · 0 rejected · 0 skipped`),
    ).toBeTruthy();
    expect((screen.getByLabelText(copy.wordsGloss) as HTMLInputElement).value).toBe('অনিচ্ছুক');
    expect((screen.getByLabelText(copy.wordsIpaGb) as HTMLInputElement).value).toBe('/rɪˈlʌktənt/');
    expect((screen.getByLabelText(copy.wordsCefr) as HTMLSelectElement).value).toBe('B2');
    expect((screen.getByLabelText(`${copy.wordsExampleEn} 1`) as HTMLInputElement).value).toBe(
      'She was reluctant.',
    );
    for (const n of [1, 2, 3]) expect(candidate(n).getAttribute('aria-pressed')).toBe('false');
    // `Text` splits a mixed-script run into one node per script, so read the whole card.
    expect(candidate(1).textContent).toContain('রি-লাক্ট্যান্ট → রিল্যাক্স');
    expect(screen.getByText('medium-core')).toBeTruthy();
    const keys = screen.getByRole('region', { name: copy.wordsKeysLabel });
    for (const shortcut of copy.wordsKeys) {
      expect(within(keys).getByText(shortcut.keys)).toBeTruthy();
      expect(within(keys).getByText(shortcut.does)).toBeTruthy();
    }
    // Audio has no URL in v0.1 (AQ33): the control is there and off.
    expect(screen.getByText(copy.wordsAudioUnavailable)).toBeTruthy();
    for (const play of screen.getAllByRole('button', { name: copy.wordsPlay })) {
      expect(play.getAttribute('aria-disabled')).toBe('true');
    }
  });

  it('picks a mnemonic with 1/2/3 outside a field, toggles it, and ignores the keys while typing', async () => {
    stubApi();
    renderAdmin('/words');
    await firstWord();

    fireEvent.keyDown(document.body, { key: '2' });
    expect(candidate(2).getAttribute('aria-pressed')).toBe('true');
    fireEvent.keyDown(document.body, { key: '3' });
    expect(candidate(2).getAttribute('aria-pressed')).toBe('false');
    expect(candidate(3).getAttribute('aria-pressed')).toBe('true');
    fireEvent.keyDown(document.body, { key: '3' });
    expect(candidate(3).getAttribute('aria-pressed')).toBe('false');

    const gloss = screen.getByLabelText(copy.wordsGloss);
    gloss.focus();
    fireEvent.keyDown(gloss, { key: '1' });
    expect(candidate(1).getAttribute('aria-pressed')).toBe('false');
    // Escape leaves the field; then the key picks.
    fireEvent.keyDown(gloss, { key: 'Escape' });
    expect(document.activeElement).not.toBe(gloss);
    fireEvent.keyDown(document.body, { key: '1' });
    expect(candidate(1).getAttribute('aria-pressed')).toBe('true');

    fireEvent.click(candidate(1));
    expect(candidate(1).getAttribute('aria-pressed')).toBe('false');
  });

  it('Ctrl+Enter saves the edit, approves with the pick and note, and moves to the next word', async () => {
    const calls = stubApi();
    renderAdmin('/words');
    await firstWord();

    fireEvent.keyDown(document.body, { key: '2' });
    fireEvent.change(screen.getByLabelText(copy.wordsNote), { target: { value: ' lands well ' } });
    const gloss = screen.getByLabelText(copy.wordsGloss);
    fireEvent.change(gloss, { target: { value: 'অনিচ্ছুক, রাজি নয়' } });
    fireEvent.keyDown(gloss, { key: 'Enter', ctrlKey: true });

    expect(await screen.findByRole('heading', { name: 'eager' })).toBeTruthy();
    expect(mutations(calls)).toEqual([
      {
        url: `/v1/admin/words/${W1}`,
        method: 'PATCH',
        body: { expectedUpdatedAt: AT, senses: [{ id: S1, glossBn: 'অনিচ্ছুক, রাজি নয়' }] },
      },
      {
        url: `/v1/admin/words/${W1}/approve`,
        method: 'POST',
        // The version the save returned, not the one first shown.
        body: { expectedUpdatedAt: SAVED_AT, mnemonicIds: [M[1]], note: 'lands well' },
      },
    ]);
    expect(
      screen.getByText(`${copy.wordsQueue} 2 / 2 · 1 approved · 0 rejected · 0 skipped`),
    ).toBeTruthy();
    // The next word starts clean.
    expect((screen.getByLabelText(copy.wordsNote) as HTMLTextAreaElement).value).toBe('');
    expect(candidate(2).getAttribute('aria-pressed')).toBe('false');
  });

  it('approves without an edit in one request, and the button does the same', async () => {
    const calls = stubApi();
    renderAdmin('/words');
    await firstWord();

    fireEvent.click(screen.getByRole('button', { name: copy.wordsApprove }));
    expect(await screen.findByRole('heading', { name: 'eager' })).toBeTruthy();
    expect(mutations(calls)).toEqual([
      {
        url: `/v1/admin/words/${W1}/approve`,
        method: 'POST',
        body: { expectedUpdatedAt: AT, mnemonicIds: [] },
      },
    ]);
  });

  it('skips with s, sending nothing, and ends on the empty queue', async () => {
    const calls = stubApi();
    renderAdmin('/words');
    await firstWord();

    fireEvent.keyDown(document.body, { key: 's' });
    expect(await screen.findByRole('heading', { name: 'eager' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: copy.wordsSkip }));
    expect(await screen.findByText(copy.wordsEmptyReview)).toBeTruthy();
    expect(mutations(calls)).toEqual([]);
    expect(
      screen.getByText(`${copy.wordsQueue} 2 / 2 · 0 approved · 0 rejected · 2 skipped`),
    ).toBeTruthy();
  });

  it('x rejects only with a reason: without one it asks for it and sends nothing', async () => {
    const calls = stubApi();
    renderAdmin('/words');
    await firstWord();

    fireEvent.keyDown(document.body, { key: 'x' });
    expect(await screen.findByText(copy.wordsRejectNeedsNote)).toBeTruthy();
    const note = screen.getByLabelText(copy.wordsNote);
    expect(document.activeElement).toBe(note);
    expect(mutations(calls)).toEqual([]);

    fireEvent.change(note, { target: { value: 'literary Bangla' } });
    // `x` typed in the note is text; leave the field first.
    fireEvent.keyDown(note, { key: 'x' });
    expect(mutations(calls)).toEqual([]);
    fireEvent.keyDown(note, { key: 'Escape' });
    fireEvent.keyDown(document.body, { key: 'x' });

    expect(await screen.findByRole('heading', { name: 'eager' })).toBeTruthy();
    expect(mutations(calls)).toEqual([
      {
        url: `/v1/admin/words/${W1}/reject`,
        method: 'POST',
        body: { expectedUpdatedAt: AT, note: 'literary Bangla' },
      },
    ]);
    expect(
      screen.getByText(`${copy.wordsQueue} 2 / 2 · 0 approved · 1 rejected · 0 skipped`),
    ).toBeTruthy();
  });

  it('stays on the word with the right message on 403 and 409, and reloads it on 409', async () => {
    let approveStatus = 403;
    const calls = stubApi((call) =>
      call.url.endsWith('/approve')
        ? problemResponse(approveStatus, approveStatus === 403 ? 'FORBIDDEN' : 'CONFLICT')
        : undefined,
    );
    renderAdmin('/words');
    await firstWord();

    fireEvent.keyDown(document.body, { key: 'Enter', ctrlKey: true });
    expect(await screen.findByText(copy.wordsForbidden)).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'reluctant' })).toBeTruthy();

    approveStatus = 409;
    const loads = calls.filter((c) => c.url === `/v1/admin/words/${W1}`).length;
    fireEvent.keyDown(document.body, { key: 'Enter', metaKey: true });
    expect(await screen.findByText(copy.wordsConflict)).toBeTruthy();
    await waitFor(() => {
      expect(calls.filter((c) => c.url === `/v1/admin/words/${W1}`).length).toBe(loads + 1);
    });
    expect(
      screen.getByText(`${copy.wordsQueue} 1 / 2 · 0 approved · 0 rejected · 0 skipped`),
    ).toBeTruthy();
  });

  it('lists what keeps the word from going live when approve is refused (NQ5), and stays on it', async () => {
    const calls = stubApi((call) =>
      call.url.endsWith('/approve')
        ? problemResponse(422, 'WORD_NOT_READY', [
            { path: 'senses.0.glossBn', code: 'too_few_glosses' },
            { path: 'senses.0.examples.0.textBn', code: 'example_bn_missing' },
            { path: 'audio', code: 'word_audio_missing' },
          ])
        : undefined,
    );
    renderAdmin('/words');
    await firstWord();

    fireEvent.click(screen.getByRole('button', { name: copy.wordsApprove }));
    expect(await screen.findByText(copy.wordsNotReady)).toBeTruthy();
    const list = screen.getByRole('list', { name: copy.wordsNotReady });
    expect(Array.from(list.querySelectorAll('li')).map((li) => li.textContent)).toEqual([
      `Sense 1 (adj): ${wordsGap.too_few_glosses}`,
      `Sense 1 (adj), example 1: ${wordsGap.example_bn_missing}`,
      `Word: ${wordsGap.word_audio_missing}`,
    ]);
    expect(screen.getByRole('heading', { name: 'reluctant' })).toBeTruthy();
    expect(
      screen.getByText(`${copy.wordsQueue} 1 / 2 · 0 approved · 0 rejected · 0 skipped`),
    ).toBeTruthy();
    expect(mutations(calls).map((c) => c.url)).toEqual([`/v1/admin/words/${W1}/approve`]);

    // The next attempt clears the list; skipping moves on.
    fireEvent.keyDown(document.body, { key: 's' });
    expect(await screen.findByRole('heading', { name: 'eager' })).toBeTruthy();
    expect(screen.queryByRole('list', { name: copy.wordsNotReady })).toBeNull();
  });

  it('shows and saves the second gloss and the BD-error note (DBQ12 (c), (d))', async () => {
    const calls = stubApi();
    renderAdmin('/words');
    await firstWord();

    const second = screen.getByLabelText(copy.wordsGloss2) as HTMLInputElement;
    const note = screen.getByLabelText(copy.wordsBdErrorNote) as HTMLTextAreaElement;
    expect(second.value).toBe('');
    expect(second.getAttribute('lang')).toBe('bn');
    expect(note.getAttribute('lang')).toBe('bn');
    fireEvent.change(second, { target: { value: 'রাজি নয়' } });
    fireEvent.change(note, { target: { value: 'অনেকে reluctant for বলে।' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: copy.wordsSave }));
    });
    await waitFor(() => expect(mutations(calls)).toHaveLength(1));
    expect(mutations(calls)[0]?.body).toEqual({
      expectedUpdatedAt: AT,
      senses: [{ id: S1, glossBn2: 'রাজি নয়', bdErrorNote: 'অনেকে reluctant for বলে।' }],
    });
  });

  it('shows the word family for review and saves an edit to it as a list (CSQ15)', async () => {
    const calls = stubApi((call) =>
      call.url === `/v1/admin/words/${W1}` && call.method === 'GET'
        ? json(wordJson(W1, 'reluctant', S1, { wordFamily: ['reluctance (n)'] }))
        : undefined,
    );
    renderAdmin('/words');
    await firstWord();

    const family = screen.getByLabelText(copy.wordsFamily) as HTMLTextAreaElement;
    expect(family.value).toBe('reluctance (n)');
    fireEvent.change(family, { target: { value: 'reluctance (n)\nreluctantly (adv)' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: copy.wordsSave }));
    });
    await waitFor(() => expect(mutations(calls)).toHaveLength(1));
    expect(mutations(calls)[0]).toEqual({
      url: `/v1/admin/words/${W1}`,
      method: 'PATCH',
      body: { expectedUpdatedAt: AT, wordFamily: ['reluctance (n)', 'reluctantly (adv)'] },
    });
  });

  it('refuses to save a blanked required field, and Save alone keeps the word on screen', async () => {
    const calls = stubApi();
    renderAdmin('/words');
    await firstWord();

    const definition = screen.getByLabelText(copy.wordsDefinition);
    fireEvent.change(definition, { target: { value: '  ' } });
    fireEvent.click(screen.getByRole('button', { name: copy.wordsSave }));
    expect(await screen.findByText(copy.wordsBlankField)).toBeTruthy();
    expect(mutations(calls)).toEqual([]);

    fireEvent.change(definition, { target: { value: 'not wanting to do something' } });
    fireEvent.change(screen.getByLabelText(copy.wordsGloss), {
      target: { value: 'অনিচ্ছুক, রাজি নয়' },
    });
    fireEvent.keyDown(document.body, { key: '1' });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: copy.wordsSave }));
    });
    await waitFor(() => expect(mutations(calls)).toHaveLength(1));
    expect(screen.getByRole('heading', { name: 'reluctant' })).toBeTruthy();
    await waitFor(() => {
      expect((screen.getByLabelText(copy.wordsGloss) as HTMLInputElement).value).toBe(
        'অনিচ্ছুক, রাজি নয়',
      );
    });
    // The pick survives the save.
    expect(candidate(1).getAttribute('aria-pressed')).toBe('true');
  });

  it('shows a live word without approve or reject, and Next moves on', async () => {
    stubApi(
      (call) =>
        call.url === `/v1/admin/words/${W1}` && call.method === 'GET'
          ? json(
              wordJson(W1, 'reluctant', S1, {
                status: 'live',
                lastReview: { decision: 'approve', at: AT, by: ADMIN, note: 'ok' },
              }),
            )
          : undefined,
      [queueItem(W1, 'reluctant')],
    );
    renderAdmin('/words');
    await firstWord();

    expect(screen.queryByRole('button', { name: copy.wordsApprove })).toBeNull();
    expect(screen.queryByRole('button', { name: copy.wordsReject })).toBeNull();
    expect(screen.getByText(new RegExp(`^Approved by ${ADMIN} at .*: ok$`))).toBeTruthy();
    // Ctrl+Enter does nothing on a word that is not in review.
    fireEvent.keyDown(document.body, { key: 'Enter', ctrlKey: true });
    fireEvent.click(screen.getByRole('button', { name: copy.wordsNext }));
    expect(await screen.findByText(copy.wordsEmptyReview)).toBeTruthy();
  });

  it('changes the queue status from the filter and starts the count again', async () => {
    const calls = stubApi();
    renderAdmin('/words');
    await firstWord();
    fireEvent.keyDown(document.body, { key: 's' });
    await screen.findByRole('heading', { name: 'eager' });

    fireEvent.change(screen.getByLabelText(copy.contentStatus), { target: { value: 'draft' } });
    await firstWord();
    expect(calls.some((c) => c.url === '/v1/admin/words?status=draft')).toBe(true);
    expect(
      screen.getByText(`${copy.wordsQueue} 1 / 2 · 0 approved · 0 rejected · 0 skipped`),
    ).toBeTruthy();
  });

  it('shows the retry on a failed queue, and the login page on a 401', async () => {
    stubApi((call) =>
      call.url.startsWith('/v1/admin/words?') ? problemResponse(500, 'INTERNAL') : undefined,
    );
    const first = renderAdmin('/words');
    expect(await screen.findByRole('button', { name: copy.retry })).toBeTruthy();
    first.unmount();

    stubApi((call) =>
      call.url.startsWith('/v1/admin/words?') ? problemResponse(401, 'UNAUTHENTICATED') : undefined,
    );
    const { router } = renderAdmin('/words');
    expect(await screen.findByRole('heading', { name: copy.signInTitle })).toBeTruthy();
    expect(router.state.location.pathname).toBe('/login');
  });

  it('says Saved after a save, clears it on the next edit, and says when there is nothing to save', async () => {
    const calls = stubApi();
    renderAdmin('/words');
    await firstWord();

    const status = screen.getByRole('status');
    fireEvent.click(screen.getByRole('button', { name: copy.wordsSave }));
    expect(await within(status).findByText(copy.wordsNothingToSave)).toBeTruthy();
    expect(mutations(calls)).toEqual([]);

    fireEvent.change(screen.getByLabelText(copy.wordsGloss), {
      target: { value: 'অনিচ্ছুক, রাজি নয়' },
    });
    expect(within(status).queryByText(copy.wordsNothingToSave)).toBeNull();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: copy.wordsSave }));
    });
    expect(await within(screen.getByRole('status')).findByText(copy.wordsSaved)).toBeTruthy();
    expect(screen.getByRole('status').getAttribute('aria-live')).toBe('polite');
    expect(mutations(calls)).toHaveLength(1);

    fireEvent.change(screen.getByLabelText(copy.wordsDefinition), {
      target: { value: 'not willing to do something' },
    });
    expect(screen.queryByText(copy.wordsSaved)).toBeNull();
  });

  it('shows a failed save as an error and never as Saved', async () => {
    stubApi((call) => (call.method === 'PATCH' ? problemResponse(403, 'FORBIDDEN') : undefined));
    renderAdmin('/words');
    await firstWord();

    fireEvent.change(screen.getByLabelText(copy.wordsGloss), {
      target: { value: 'অনিচ্ছুক, রাজি নয়' },
    });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: copy.wordsSave }));
    });
    expect(await screen.findByText(copy.wordsForbidden)).toBeTruthy();
    expect(screen.getByRole('alert')).toBeTruthy();
    expect(screen.queryByText(copy.wordsSaved)).toBeNull();
  });

  it('says how words reach review when the review queue is empty, and names the status otherwise', async () => {
    stubApi(undefined, []);
    renderAdmin('/words');
    expect(await screen.findByText(copy.wordsEmptyReview)).toBeTruthy();

    fireEvent.change(screen.getByLabelText(copy.contentStatus), { target: { value: 'archived' } });
    expect(await screen.findByText(wordsEmptyStatus('archived'))).toBeTruthy();
  });

  it('stacks the sense fields one under another and splits only the paired rows', async () => {
    stubApi();
    renderAdmin('/words');
    await firstWord();

    // jsdom does no layout, so the overlap itself cannot be measured here (the
    // supervisor checks it in a browser). What caused it can: a zero flex-basis on a
    // field in a vertical stack. Only the side-by-side fields may carry one.
    const basis = (id: string): string =>
      getComputedStyle(screen.getByTestId(`field-${id}`)).flexBasis;
    for (const id of [
      `sense-def-${S1}`,
      `sense-gloss-${S1}`,
      `sense-gloss2-${S1}`,
      `sense-bd-note-${S1}`,
      `sense-coll-${S1}`,
      'word-family',
      'word-note',
    ]) {
      expect(['', 'auto']).toContain(basis(id));
    }
    for (const id of ['word-ipa-gb', 'word-ipa-us', `example-en-${E1}`, `example-bn-${E1}`]) {
      expect(basis(id)).toMatch(/^0(px|%)?$/);
    }
    // Each sense is its own titled section, and a multi-line field starts tall.
    expect(screen.getByRole('region', { name: 'Sense 1 (adj)' })).toBeTruthy();
    expect(
      (screen.getByLabelText(copy.wordsCollocations) as HTMLTextAreaElement).style.minHeight,
    ).not.toBe('');
  });
});
