import { afterEach, describe, expect, it, vi } from 'vitest';
import { AdminApiError } from '../api';
import {
  applyContentStatus,
  contentListQuery,
  contentMoveLines,
  contentMoveMessage,
  contentMoveNeedsConfirm,
  fetchContentList,
  formatContentUpdated,
  isContentStatusFilter,
  movesForStatus,
  patchContentStatus,
} from '../content';
import { copy, wordsGap } from '../copy';
import { problemResponse, requestUrl } from './render';

const ID = '01900000-0000-7000-8000-0000000000c3';
const OTHER = '01900000-0000-7000-8000-0000000000d4';
const ISO = '2026-11-19T18:04:05.000Z';

afterEach(() => {
  vi.unstubAllGlobals();
});

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function stubFetch(response: Response): ReturnType<typeof vi.fn> {
  const fetchMock = vi.fn(() => Promise.resolve(response));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

const ROW = {
  kind: 'unit' as const,
  id: ID,
  label: 'river-unit',
  status: 'draft' as const,
  updatedAt: ISO,
};

describe('movesForStatus', () => {
  it('lists the moves that exist, and not the ones that skip review', () => {
    expect(movesForStatus('draft')).toEqual([
      { from: 'draft', to: 'in_review', label: copy.contentSendToReview },
    ]);
    expect(movesForStatus('in_review')).toEqual([
      { from: 'in_review', to: 'live', label: copy.contentApprove },
      { from: 'in_review', to: 'draft', label: copy.contentBackToDraft },
    ]);
    expect(movesForStatus('live')).toEqual([
      { from: 'live', to: 'archived', label: copy.contentArchive },
    ]);
    expect(movesForStatus('archived')).toEqual([
      { from: 'archived', to: 'draft', label: copy.contentBackToDraft },
    ]);
    expect(movesForStatus('draft').some((move) => move.to === 'live')).toBe(false);
  });
});

describe('contentMoveNeedsConfirm', () => {
  it('confirms only the approve move', () => {
    expect(contentMoveNeedsConfirm('in_review', 'live')).toBe(true);
    expect(contentMoveNeedsConfirm('draft', 'in_review')).toBe(false);
    expect(contentMoveNeedsConfirm('in_review', 'draft')).toBe(false);
    expect(contentMoveNeedsConfirm('live', 'archived')).toBe(false);
    expect(contentMoveNeedsConfirm('archived', 'draft')).toBe(false);
  });
});

describe('contentListQuery', () => {
  it('always sends kind, and omits an empty status, search and cursor', () => {
    expect(contentListQuery({ kind: 'unit', status: 'all', q: '   ' })).toBe('kind=unit');
    expect(contentListQuery({ kind: 'word', status: 'all', q: '', cursor: '' })).toBe('kind=word');
  });

  it('trims the prefix and encodes characters that are not safe in a query string', () => {
    expect(contentListQuery({ kind: 'lesson', status: 'draft', q: ' riv ', cursor: 'a b/c' })).toBe(
      'kind=lesson&status=draft&q=riv&cursor=a+b%2Fc',
    );
  });
});

describe('isContentStatusFilter', () => {
  it('accepts the filter values and rejects anything else', () => {
    expect(isContentStatusFilter('all')).toBe(true);
    expect(isContentStatusFilter('in_review')).toBe(true);
    expect(isContentStatusFilter('retired')).toBe(false);
  });
});

describe('contentMoveMessage', () => {
  it('maps each known refusal to its row copy and the rest to the generic error', () => {
    expect(contentMoveMessage(new AdminApiError(403, 'FORBIDDEN'))).toBe(copy.contentForbidden);
    expect(contentMoveMessage(new AdminApiError(409, 'CONFLICT'))).toBe(copy.contentConflict);
    expect(
      contentMoveMessage(
        new AdminApiError(422, 'WORD_NOT_READY', [{ path: 'cefr', code: 'cefr_missing' }]),
      ),
    ).toBe(copy.wordsNotReady);
    expect(
      contentMoveMessage(
        new AdminApiError(422, 'VALIDATION_FAILED', [
          { path: `exercises.${ID}`, code: 'exercise_target_missing' },
        ]),
      ),
    ).toBe(copy.contentLessonNotReady);
    expect(
      contentMoveMessage(
        new AdminApiError(422, 'VALIDATION_FAILED', [{ path: 'to', code: 'no_such_transition' }]),
      ),
    ).toBe(copy.contentInvalid);
    expect(contentMoveMessage(new AdminApiError(404, 'NOT_FOUND'))).toBe(copy.contentNotFound);
    expect(contentMoveMessage(new AdminApiError(500, 'INTERNAL'))).toBe(copy.unexpected);
    expect(contentMoveMessage(new Error('offline'))).toBe(copy.unexpected);
  });
});

describe('contentMoveLines', () => {
  it('lists a word gap by position, as the word editor names it', () => {
    const err = new AdminApiError(422, 'WORD_NOT_READY', [
      { path: 'senses.0.glossBn', code: 'too_few_glosses' },
      { path: 'senses.1.examples.0.textBn', code: 'example_bn_missing' },
      { path: 'ipaUs', code: 'ipa_missing' },
    ]);
    expect(contentMoveLines(err)).toEqual([
      `Sense 1: ${wordsGap.too_few_glosses}`,
      `Sense 2, example 1: ${wordsGap.example_bn_missing}`,
      `Word: ${wordsGap.ipa_missing}`,
    ]);
  });

  it('lists each lesson exercise with nothing to remember, and nothing for other errors', () => {
    const err = new AdminApiError(422, 'VALIDATION_FAILED', [
      { path: `exercises.${ID}`, code: 'exercise_target_missing' },
    ]);
    expect(contentMoveLines(err)).toEqual([
      `${copy.contentExercise} ${ID.slice(0, 8)}: ${copy.contentExerciseNoTarget}`,
    ]);
    expect(contentMoveLines(new AdminApiError(403, 'FORBIDDEN'))).toEqual([]);
    expect(contentMoveLines(new Error('offline'))).toEqual([]);
  });
});

describe('applyContentStatus', () => {
  it("replaces that row's status and leaves the time and the other rows", () => {
    const pages = [
      {
        data: [ROW, { ...ROW, id: OTHER, label: 'other-unit', status: 'live' as const }],
        nextCursor: 'cursor-1',
      },
    ];

    const next = applyContentStatus(pages, ID, 'in_review');

    expect(next[0]?.data[0]).toEqual({ ...ROW, status: 'in_review' });
    expect(next[0]?.data[1]).toEqual(pages[0]?.data[1]);
    expect(next[0]?.nextCursor).toBe('cursor-1');
    expect(pages[0]?.data[0]?.status).toBe('draft');
  });

  it('leaves a page unchanged when the id is not on it', () => {
    const pages = [{ data: [ROW], nextCursor: null }];
    expect(applyContentStatus(pages, OTHER, 'archived')[0]?.data[0]).toEqual(ROW);
  });
});

describe('formatContentUpdated', () => {
  it('formats the instant in the local zone as YYYY-MM-DD HH:mm:ss', () => {
    const iso = '2026-06-15T18:04:05.000Z';
    const date = new Date(iso);
    const pad = (n: number): string => String(n).padStart(2, '0');
    expect(formatContentUpdated(iso)).toBe(
      `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`,
    );
    expect(formatContentUpdated(iso)).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/);
  });

  it('returns an unparseable value unchanged', () => {
    expect(formatContentUpdated('not-a-time')).toBe('not-a-time');
  });
});

describe('fetchContentList', () => {
  it('requests the list with the cookie and parses the body', async () => {
    const fetchMock = stubFetch(jsonResponse({ data: [ROW], nextCursor: null }));

    const page = await fetchContentList('kind=unit&status=draft');

    expect(page.data[0]?.label).toBe('river-unit');
    expect(page.nextCursor).toBeNull();
    const [url, init] = fetchMock.mock.calls[0] as [RequestInfo, RequestInit];
    expect(requestUrl(url)).toBe('/v1/admin/content?kind=unit&status=draft');
    expect(init.credentials).toBe('include');
    expect(new Headers(init.headers).get('x-boro-admin')).toBe('1');
  });

  it('omits the question mark when there is no query', async () => {
    const fetchMock = stubFetch(jsonResponse({ data: [], nextCursor: null }));

    const page = await fetchContentList('');

    expect(page.data).toEqual([]);
    expect(requestUrl(fetchMock.mock.calls[0]?.[0] as RequestInfo)).toBe('/v1/admin/content');
  });

  it('rejects a body that is not the content list', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(problemResponse(200, 'INTERNAL'))),
    );
    await expect(fetchContentList('kind=unit')).rejects.toThrow();
  });
});

describe('patchContentStatus', () => {
  it('sends from and to with the cookie and parses the new status', async () => {
    const fetchMock = stubFetch(
      jsonResponse({ kind: 'unit', id: ID, status: 'in_review', publishedVersion: null }),
    );

    const result = await patchContentStatus('unit', ID, { from: 'draft', to: 'in_review' });

    expect(result).toEqual({ kind: 'unit', id: ID, status: 'in_review', publishedVersion: null });
    const [url, init] = fetchMock.mock.calls[0] as [RequestInfo, RequestInit];
    expect(requestUrl(url)).toBe(`/v1/admin/content/unit/${ID}/status`);
    expect(init.method).toBe('PATCH');
    expect(init.credentials).toBe('include');
    expect(new Headers(init.headers).get('x-boro-admin')).toBe('1');
    expect(new Headers(init.headers).get('content-type')).toBe('application/json');
    expect(JSON.parse(String(init.body))).toEqual({ from: 'draft', to: 'in_review' });
  });

  it('rejects a conflict without hiding the status', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(problemResponse(409, 'CONFLICT'))),
    );
    await expect(
      patchContentStatus('unit', ID, { from: 'draft', to: 'in_review' }),
    ).rejects.toMatchObject({ status: 409, code: 'CONFLICT' });
  });
});
