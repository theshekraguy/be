import { describe, expect, it } from 'vitest';
import { buildLearnerRequest } from '../request';

describe('buildLearnerRequest', () => {
  it('keeps a POST as JSON with content-type, and adds auth and idempotency only when given', () => {
    expect(
      buildLearnerRequest({
        body: { lessonId: 'x' },
        accessToken: 'tok',
        idempotencyKey: 'key',
      }),
    ).toEqual({
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: 'Bearer tok',
        'idempotency-key': 'key',
      },
      body: '{"lessonId":"x"}',
    });
  });

  it('defaults to POST when the method is omitted, with no extra headers', () => {
    expect(buildLearnerRequest({ body: { a: 1 } })).toEqual({
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{"a":1}',
    });
  });

  it('sends a PATCH as JSON, and adds an idempotency header only when one was kept', () => {
    expect(
      buildLearnerRequest({
        method: 'PATCH',
        body: { theme: 'dark' },
        accessToken: 'tok',
      }),
    ).toEqual({
      method: 'PATCH',
      headers: {
        'content-type': 'application/json',
        authorization: 'Bearer tok',
      },
      body: '{"theme":"dark"}',
    });
    expect(
      buildLearnerRequest({
        method: 'PATCH',
        body: { haptics: false },
        idempotencyKey: 'key',
      }).headers['idempotency-key'],
    ).toBe('key');
  });

  it('sends a GET with no body and no content-type, even if a body was passed', () => {
    expect(
      buildLearnerRequest({
        method: 'GET',
        body: { limit: 30 },
        accessToken: 'tok',
      }),
    ).toEqual({
      method: 'GET',
      headers: { authorization: 'Bearer tok' },
    });
  });

  it('sends a PUT as JSON with the idempotency header (My Words capture)', () => {
    expect(
      buildLearnerRequest({
        method: 'PUT',
        body: { text: 'bazaar', source: 'typed' },
        accessToken: 'tok',
        idempotencyKey: 'key-1',
      }),
    ).toEqual({
      method: 'PUT',
      headers: {
        'content-type': 'application/json',
        authorization: 'Bearer tok',
        'idempotency-key': 'key-1',
      },
      body: '{"text":"bazaar","source":"typed"}',
    });
  });

  it('sends a DELETE with no body and no content-type, keeping the idempotency header', () => {
    expect(
      buildLearnerRequest({
        method: 'DELETE',
        body: { ignored: true },
        accessToken: 'tok',
        idempotencyKey: 'key-2',
      }),
    ).toEqual({
      method: 'DELETE',
      headers: { authorization: 'Bearer tok', 'idempotency-key': 'key-2' },
    });
  });
});
