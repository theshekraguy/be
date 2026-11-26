import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { createTranslator } from '@boro/i18n';
import { MISTAKE_LEDGER } from '@boro/learning-engine';
import { ApiError } from '../../api/errors';
import {
  advanceRetry,
  canPractise,
  clearedElsewhere,
  ledgerRows,
  mistakeEmptyCopy,
  mistakeExpectedLine,
  mistakeFeedback,
  mistakeProgressLabel,
  mistakePromptText,
  playableRetries,
  retryFinished,
  retrySummary,
  startRetry,
} from '../state';

describe('mistakeProgressLabel', () => {
  const bnDigits = createTranslator('bn', true);
  const bnLatin = createTranslator('bn', false);
  const en = createTranslator('en', false);

  it('counts against the engine constant, in Bangla digits', () => {
    expect(MISTAKE_LEDGER.resolveAfterCorrects).toBe(2);
    expect(mistakeProgressLabel(0, bnDigits)).toBe('০ / ২ দিন');
    expect(mistakeProgressLabel(1, bnDigits)).toBe('১ / ২ দিন');
  });

  it('drops a negative, a fraction, or a non-number down to a whole zero', () => {
    expect(mistakeProgressLabel(-1, bnDigits)).toBe('০ / ২ দিন');
    expect(mistakeProgressLabel(1.9, bnDigits)).toBe('১ / ২ দিন');
    expect(mistakeProgressLabel(Number.NaN, bnDigits)).toBe('০ / ২ দিন');
    expect(mistakeProgressLabel(Number.POSITIVE_INFINITY, bnDigits)).toBe('০ / ২ দিন');
  });

  it('uses Latin digits in Bangla, and English when asked', () => {
    expect(mistakeProgressLabel(1, bnLatin)).toBe('1 / 2 দিন');
    expect(mistakeProgressLabel(1, en)).toBe('1 / 2 days');
  });
});

describe('mistakeExpectedLine', () => {
  const bnLatin = createTranslator('bn', false);
  const en = createTranslator('en', false);

  it('omits the line when the expected answer is empty', () => {
    expect(mistakeExpectedLine('', bnLatin)).toBeNull();
    expect(mistakeExpectedLine('মাছ', bnLatin)).toBe('সঠিক: মাছ');
    expect(mistakeExpectedLine('fish', en)).toBe('Correct: fish');
    const screen = readFileSync(
      join(dirname(fileURLToPath(import.meta.url)), '../../../app/mistakes.tsx'),
      'utf8',
    );
    expect(screen).toContain('mistakeExpectedLine(mistake.expectedAnswer, copy)');
  });
});

describe('mistakePromptText', () => {
  const prompt = {
    bn: 'ইলিশ মাছের ইংরেজি কোনটি?',
    en: 'Which English word means ইলিশ?',
  };

  it('picks the active locale and omits a null prompt', () => {
    expect(mistakePromptText(prompt, 'bn')).toBe('ইলিশ মাছের ইংরেজি কোনটি?');
    expect(mistakePromptText(prompt, 'en')).toBe('Which English word means ইলিশ?');
    expect(mistakePromptText(null, 'bn')).toBeNull();
    const screen = readFileSync(
      join(dirname(fileURLToPath(import.meta.url)), '../../../app/mistakes.tsx'),
      'utf8',
    );
    expect(screen).toContain('mistakePromptText(mistake.prompt, copy.locale)');
  });
});

describe('mistakeEmptyCopy', () => {
  const bnDigits = createTranslator('bn', true);
  const bnLatin = createTranslator('bn', false);
  const en = createTranslator('en', false);

  it('says mistakes leave after the same number of different days', () => {
    expect(mistakeEmptyCopy(bnDigits)).toBe(
      'ভুল এখানে জমা হয়। ২টা আলাদা দিনে ঠিক করলে সেটা খাতা থেকে চলে যায়',
    );
    expect(mistakeEmptyCopy(bnLatin)).toBe(
      'ভুল এখানে জমা হয়। 2টা আলাদা দিনে ঠিক করলে সেটা খাতা থেকে চলে যায়',
    );
    expect(mistakeEmptyCopy(en)).toContain('2');
  });
});

describe('canPractise', () => {
  it('is offered only when the ledger has a row', () => {
    expect(canPractise(0)).toBe(false);
    expect(canPractise(-1)).toBe(false);
    expect(canPractise(Number.NaN)).toBe(false);
    expect(canPractise(1)).toBe(true);
  });
});

describe('ledgerRows', () => {
  it('keeps page order and does not copy a page into itself', () => {
    const first = [{ id: 'a' }, { id: 'b' }];
    const second = [{ id: 'c' }];
    expect(ledgerRows([{ data: first }, { data: second }])).toEqual([
      { id: 'a' },
      { id: 'b' },
      { id: 'c' },
    ]);
    expect(first).toEqual([{ id: 'a' }, { id: 'b' }]);
    expect(ledgerRows([])).toEqual([]);
  });
});

describe('playableRetries', () => {
  const items = [
    { itemId: 'a', exercise: { type: 'mcq_text' } },
    { itemId: 'b', exercise: { type: 'speak_repeat' } },
    { itemId: 'c', exercise: { type: 'fill_blank' } },
    { itemId: 'd', exercise: { type: 'dictation' } },
  ];

  it('keeps the types this screen can draw, in order', () => {
    expect(playableRetries(items).map((item) => item.itemId)).toEqual(['a', 'c', 'd']);
    expect(items.map((item) => item.itemId)).toEqual(['a', 'b', 'c', 'd']);
  });

  it('is empty when nothing can be drawn', () => {
    expect(playableRetries([{ itemId: 'b', exercise: { type: 'speak_repeat' } }])).toEqual([]);
  });
});

describe('retry walk', () => {
  it('starts at the first item with nothing counted', () => {
    expect(startRetry()).toEqual({ index: 0, answered: 0, correct: 0, cleared: 0 });
  });

  it('is finished on an empty set and once the index steps off the end', () => {
    expect(retryFinished(0, 0)).toBe(true);
    expect(retryFinished(0, 2)).toBe(false);
    expect(retryFinished(1, 2)).toBe(false);
    expect(retryFinished(2, 2)).toBe(true);
  });

  it('counts a correct, a clear, and a miss, and ignores a row already gone', () => {
    const started = startRetry();
    const correct = advanceRetry(started, { correct: true, resolved: false });
    const cleared = advanceRetry(correct, { correct: true, resolved: true });
    const missed = advanceRetry(cleared, { correct: false, resolved: false });
    const skipped = advanceRetry(missed, 'skipped');

    expect(correct).toEqual({ index: 1, answered: 1, correct: 1, cleared: 0 });
    expect(cleared).toEqual({ index: 2, answered: 2, correct: 2, cleared: 1 });
    expect(missed).toEqual({ index: 3, answered: 3, correct: 2, cleared: 1 });
    expect(skipped).toEqual({ index: 4, answered: 3, correct: 2, cleared: 1 });
    expect(started).toEqual({ index: 0, answered: 0, correct: 0, cleared: 0 });
    expect(retrySummary(skipped)).toEqual({ answered: 3, correct: 2, cleared: 1 });
  });

  it('renders a broken count as zero', () => {
    expect(
      retrySummary({
        index: 1,
        answered: Number.NaN,
        correct: -1,
        cleared: Number.POSITIVE_INFINITY,
      }),
    ).toEqual({ answered: 0, correct: 0, cleared: 0 });
  });
});

describe('mistakeFeedback', () => {
  it('uses the lesson title, and a ledger line only when the answer was right', () => {
    expect(mistakeFeedback(false, 'exact', false)).toEqual({
      titleKey: 'lesson.wrong',
      lineKey: null,
    });
    expect(mistakeFeedback(true, 'exact', false)).toEqual({
      titleKey: 'lesson.correct',
      lineKey: 'mistakes.anotherDay',
    });
    expect(mistakeFeedback(true, 'typo', false).titleKey).toBe('lesson.almost');
    expect(mistakeFeedback(true, 'spelling', false).titleKey).toBe('lesson.spellingNote');
    expect(mistakeFeedback(true, 'exact', true)).toEqual({
      titleKey: 'lesson.correct',
      lineKey: 'mistakes.cleared',
    });
  });

  it('says the row left even if a resolve arrives on a miss', () => {
    expect(mistakeFeedback(false, 'exact', true).lineKey).toBe('mistakes.cleared');
  });
});

describe('clearedElsewhere', () => {
  it('is only the not-found code', () => {
    expect(clearedElsewhere(new ApiError('MISTAKE_NOT_FOUND', 404))).toBe(true);
    expect(clearedElsewhere(new ApiError('INTERNAL', 500))).toBe(false);
    expect(clearedElsewhere(new ApiError('NETWORK', 0))).toBe(false);
    expect(clearedElsewhere(new Error('MISTAKE_NOT_FOUND'))).toBe(false);
    expect(clearedElsewhere(null)).toBe(false);
  });
});
