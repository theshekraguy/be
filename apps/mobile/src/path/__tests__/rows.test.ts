import { describe, expect, it } from 'vitest';
import { createTranslator } from '@boro/i18n';
import { space, typography } from '@boro/tokens';
import {
  LESSON_NODE_ESTIMATE,
  PATH_ROW_ESTIMATE,
  UNIT_HEADER_ESTIMATE,
  ZIGZAG_STEP,
  currentRowIndex,
  lessonsDone,
  pathRowKey,
  pathRowSize,
  pathRowType,
  pathRows as buildRows,
  zigZagOffset,
  type PathUnitSource,
} from '../rows';

const bnDigits = createTranslator('bn', true);
const bnLatin = createTranslator('bn', false);
const en = createTranslator('en', false);

function pathRows(units: readonly PathUnitSource[]) {
  return buildRows(units, bnDigits);
}

const title = { bn: 'বাজার', en: 'The market' };

function unit(
  id: string,
  ordinal: number,
  lessons: PathUnitSource['lessons'],
  heading: PathUnitSource['title'] = null,
): PathUnitSource {
  return { id, ordinal, cefr: 'A1', title: heading, lessons };
}

describe('zigZagOffset', () => {
  it('walks left, centre, right, then repeats, and stays centred on a bad index', () => {
    expect(ZIGZAG_STEP).toBe(space[8]);
    expect(zigZagOffset(0)).toBe(-space[8]);
    expect(zigZagOffset(1)).toBe(0);
    expect(zigZagOffset(2)).toBe(space[8]);
    expect(zigZagOffset(3)).toBe(-space[8]);
    expect(zigZagOffset(5)).toBe(space[8]);
    expect(zigZagOffset(-1)).toBe(0);
    expect(zigZagOffset(1.5)).toBe(0);
    expect(zigZagOffset(Number.NaN)).toBe(0);
  });
});

describe('lessonsDone', () => {
  it('counts only lessons finished at least once', () => {
    expect(
      lessonsDone([
        { status: 'complete' },
        { status: 'current' },
        { status: 'locked' },
        { status: 'complete' },
      ]),
    ).toEqual({ done: 2, total: 4 });
    expect(lessonsDone([])).toEqual({ done: 0, total: 0 });
  });
});

describe('pathRows', () => {
  const units = [
    unit('u1', 2, [
      { id: 'a', status: 'complete', title },
      { id: 'b', status: 'current', title: null },
    ]),
    unit('u2', 0, [{ id: 'c', status: 'locked', title: { bn: 'নদী', en: 'The river' } }], {
      bn: 'দ্বিতীয়',
      en: 'Second',
    }),
  ];

  it('flattens units in order, with stable keys and a lesson index that skips headers', () => {
    const rows = pathRows(units);
    expect(rows.map(pathRowKey)).toEqual([
      'unit:u1',
      'lesson:a',
      'lesson:b',
      'unit:u2',
      'lesson:c',
    ]);
    expect(rows.map(pathRowType)).toEqual([
      'unit-header',
      'lesson-node',
      'lesson-node',
      'unit-header',
      'lesson-node',
    ]);

    const third = rows[4];
    expect(third?.kind).toBe('lesson-node');
    if (third?.kind === 'lesson-node') {
      expect(third.lessonIndex).toBe(2);
      expect(third.status).toBe('locked');
      expect(third.title).toBe('নদী');
    }

    const firstLesson = rows[1];
    if (firstLesson?.kind === 'lesson-node') expect(firstLesson.lessonIndex).toBe(0);
    const untitled = rows[2];
    if (untitled?.kind === 'lesson-node') expect(untitled.title).toBeNull();
  });

  it('uses the unit title when it has one, and Unit N with Bangla digits otherwise', () => {
    const rows = pathRows(units);
    const first = rows[0];
    const second = rows[3];
    expect(first?.kind).toBe('unit-header');
    expect(second?.kind).toBe('unit-header');
    if (first?.kind === 'unit-header') {
      expect(first.heading).toBe('ইউনিট ২');
      expect(first.cefr).toBe('A1');
      expect(first.doneLabel).toBe('১ / ২ শেষ');
      expect([first.done, first.total]).toEqual([1, 2]);
    }
    if (second?.kind === 'unit-header') {
      expect(second.heading).toBe('দ্বিতীয়');
      expect(second.doneLabel).toBe('০ / ১ শেষ');
    }
  });

  it('numbers a unit from its place in the list when the ordinal is not a positive integer', () => {
    const rows = pathRows([unit('z', 0, []), unit('y', -3, []), unit('x', 1.5, [])]);
    expect(rows.map((row) => (row.kind === 'unit-header' ? row.heading : ''))).toEqual([
      'ইউনিট ১',
      'ইউনিট ২',
      'ইউনিট ৩',
    ]);
    const empty = rows[0];
    if (empty?.kind === 'unit-header') expect(empty.doneLabel).toBe('০ / ০ শেষ');
  });

  it('is empty when there are no units', () => {
    expect(pathRows([])).toEqual([]);
  });

  it('uses the translator for titles and digits, not a constant locale', () => {
    const one = [unit('u1', 2, [{ id: 'a', status: 'current', title }])];
    const latin = buildRows(one, bnLatin);
    const english = buildRows(one, en);
    const bnHeader = latin[0];
    const enHeader = english[0];
    const bnLesson = latin[1];
    const enLesson = english[1];
    if (bnHeader?.kind === 'unit-header') {
      expect(bnHeader.heading).toBe('ইউনিট 2');
      expect(bnHeader.doneLabel).toBe('0 / 1 শেষ');
    }
    if (enHeader?.kind === 'unit-header') {
      expect(enHeader.heading).toBe('Unit 2');
      expect(enHeader.doneLabel).toBe('0 / 1 done');
    }
    if (bnLesson?.kind === 'lesson-node') expect(bnLesson.title).toBe('বাজার');
    if (enLesson?.kind === 'lesson-node') expect(enLesson.title).toBe('The market');
  });
});

describe('currentRowIndex', () => {
  const rows = pathRows([
    unit('u1', 1, [
      { id: 'a', status: 'complete', title: null },
      { id: 'b', status: 'current', title: null },
    ]),
  ]);

  it('finds the current lesson and ignores a unit id that happens to match', () => {
    expect(currentRowIndex(rows, 'b')).toBe(2);
    expect(currentRowIndex(rows, null)).toBeNull();
    expect(currentRowIndex(rows, 'missing')).toBeNull();
    expect(currentRowIndex(rows, 'u1')).toBeNull();
  });
});

describe('row size', () => {
  it('takes header and node estimates from the type scale and the space scale', () => {
    const header =
      (typography['label-m'].lineHeightBn ?? typography['label-m'].lineHeight) +
      (typography['title-m'].lineHeightBn ?? typography['title-m'].lineHeight) +
      (typography['body-s'].lineHeightBn ?? typography['body-s'].lineHeight) +
      space[3] +
      space[2] * 3 +
      space[5] * 2 +
      space[4] * 2;
    expect(UNIT_HEADER_ESTIMATE).toBe(header);
    expect(LESSON_NODE_ESTIMATE).toBe(space[12] + space[3]);
    expect(PATH_ROW_ESTIMATE).toBe(Math.max(LESSON_NODE_ESTIMATE, UNIT_HEADER_ESTIMATE));
    expect(PATH_ROW_ESTIMATE).toBeGreaterThanOrEqual(UNIT_HEADER_ESTIMATE);

    const rows = pathRows([unit('u', 1, [{ id: 'a', status: 'current', title: null }])]);
    const headerRow = rows[0];
    const nodeRow = rows[1];
    if (headerRow === undefined || nodeRow === undefined) throw new Error('rows');
    expect(pathRowSize(headerRow)).toBe(UNIT_HEADER_ESTIMATE);
    expect(pathRowSize(nodeRow)).toBe(LESSON_NODE_ESTIMATE);
  });
});
