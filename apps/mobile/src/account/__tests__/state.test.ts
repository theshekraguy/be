import { describe, expect, it } from 'vitest';
import { createTranslator } from '@boro/i18n';
import { DeletionRequest, type ExportBundle } from '@boro/schemas';
import { ApiError } from '../../api/errors';
import { learnerCopy } from '../../copy';
import {
  DELETE_CONFIRM,
  REASON_MAX_CHARS,
  canDelete,
  deleteAlreadyGone,
  deletionRequest,
  exportByteLength,
  exportJson,
  exportSections,
  exportSizeLabel,
  reasonCountLabel,
} from '../state';

const bundle = {
  exportedAt: '2026-11-19T00:00:00.000Z',
  account: {
    id: '0193a000-0000-7000-8000-0000000000aa',
    email: null,
    displayName: 'নদী',
    locale: 'bn',
    isGuest: true,
    createdAt: '2026-11-19T00:00:00.000Z',
  },
  progress: {
    totalXp: 0,
    pearls: 0,
    streak: { current: 0, longest: 0 },
    lessons: [],
    trees: [],
    achievements: [],
  },
  srsCards: [],
  wordJournal: [],
  notes: [],
  certificates: [],
} satisfies ExportBundle;

describe('canDelete', () => {
  it('accepts only the trimmed API literal', () => {
    expect(canDelete(DELETE_CONFIRM)).toBe(true);
    expect(canDelete('  DELETE\n')).toBe(true);
    expect(canDelete('delete')).toBe(false);
    expect(canDelete('')).toBe(false);
    expect(canDelete('DELETE please')).toBe(false);
  });
});

describe('deletionRequest', () => {
  it('omits a blank reason and keeps a real one, trimmed', () => {
    expect(deletionRequest('nope', 'because')).toBeNull();
    expect(deletionRequest(' DELETE ', '   ')).toEqual({ confirmText: 'DELETE' });
    expect(deletionRequest('DELETE', '  too hard  ')).toEqual({
      confirmText: 'DELETE',
      reason: 'too hard',
    });
  });

  it('refuses a reason the schema would reject, and accepts one at the limit', () => {
    const atLimit = 'ক'.repeat(REASON_MAX_CHARS);
    const over = 'ক'.repeat(REASON_MAX_CHARS + 1);
    expect(deletionRequest('DELETE', atLimit)).toEqual({ confirmText: 'DELETE', reason: atLimit });
    expect(deletionRequest('DELETE', `  ${over}`)).toBeNull();
    expect(DeletionRequest.safeParse({ confirmText: 'DELETE', reason: atLimit }).success).toBe(
      true,
    );
    expect(DeletionRequest.safeParse({ confirmText: 'DELETE', reason: over }).success).toBe(false);
  });
});

describe('reasonCountLabel', () => {
  const bnDigits = createTranslator('bn', true);
  const bnLatin = createTranslator('bn', false);
  const en = createTranslator('en', false);

  it('counts characters against the limit, in the translator numeral setting', () => {
    expect(reasonCountLabel('', bnDigits)).toBe('০ / ৫০০ অক্ষর');
    expect(reasonCountLabel('abcd', bnDigits)).toBe('৪ / ৫০০ অক্ষর');
    expect(reasonCountLabel('abcd', bnLatin)).toBe('4 / 500 অক্ষর');
    expect(reasonCountLabel('abcd', en)).toBe('4 / 500 characters');
  });
});

describe('deleteAlreadyGone', () => {
  it('treats only an auth rejection as an account that is already gone', () => {
    expect(deleteAlreadyGone(new ApiError('UNAUTHENTICATED', 401))).toBe(true);
    expect(deleteAlreadyGone(new ApiError('NETWORK', 0))).toBe(false);
    expect(deleteAlreadyGone(new ApiError('TIMEOUT', 0))).toBe(false);
    expect(deleteAlreadyGone(new Error('nope'))).toBe(false);
  });
});

describe('export', () => {
  const bnDigits = createTranslator('bn', true);
  const en = createTranslator('en', false);

  it('lists the five bundle sections, in order, in the translator language', () => {
    expect(exportSections(bnDigits).map((section) => section.id)).toEqual([
      'account.section.progress',
      'account.section.cards',
      'account.section.journal',
      'account.section.notes',
      'account.section.certificates',
    ]);
    expect(exportSections(bnDigits).map((section) => section.label)).toEqual([
      learnerCopy(bnDigits, 'account.section.progress'),
      learnerCopy(bnDigits, 'account.section.cards'),
      learnerCopy(bnDigits, 'account.section.journal'),
      learnerCopy(bnDigits, 'account.section.notes'),
      learnerCopy(bnDigits, 'account.section.certificates'),
    ]);
    expect(exportSections(bnDigits)[0]?.label).toContain('অগ্রগতি');
    expect(exportSections(en)[0]?.label).toContain('Progress');
  });

  it('pretty-prints the bundle and labels its UTF-8 size', () => {
    const json = exportJson(bundle);
    expect(json).toBe(JSON.stringify(bundle, null, 2));
    expect(json).toContain('\n');
    expect(exportByteLength('a')).toBe(1);
    expect(exportByteLength('ক')).toBe(3);
    expect(exportSizeLabel('x', bnDigits)).toBe('আকার ১ বাইট');
    expect(exportSizeLabel('x', createTranslator('bn', false))).toBe('আকার 1 বাইট');
    expect(exportSizeLabel(json, bnDigits)).toBe(
      learnerCopy(bnDigits, 'account.exportSize', { bytes: exportByteLength(json) }),
    );
  });
});
