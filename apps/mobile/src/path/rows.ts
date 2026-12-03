/**
 * The unit map, as a flat list. Pure: the screen renders the rows and scrolls.
 *
 * Teaching order is the order `GET /v1/learn/path` already returns (P60). A lesson
 * finished at least once is done; `current` and `locked` are not. Counts and
 * fallback titles go out through the translator the caller passes (AQ26, P48).
 */
import type { PathNodeStatus } from '@boro/schemas';
import type { Translator } from '@boro/i18n';
import { space, typography } from '@boro/tokens';
import type { Link } from './trail';
import { learnerCopy } from '../copy';

export interface PathLessonSource {
  readonly id: string;
  readonly status: PathNodeStatus;
  readonly title: { readonly bn: string; readonly en: string } | null;
}

export interface PathUnitSource {
  readonly id: string;
  readonly ordinal: number;
  readonly cefr: string;
  readonly title: { readonly bn: string; readonly en: string } | null;
  readonly lessons: readonly PathLessonSource[];
}

export interface UnitHeaderRow {
  readonly kind: 'unit-header';
  readonly key: string;
  readonly unitId: string;
  readonly cefr: string;
  readonly heading: string;
  readonly doneLabel: string;
  /** The same counts as numbers, for the banner's progress bar. */
  readonly done: number;
  readonly total: number;
  // TODO(spec): PathUnit.icon and colorToken are not on this row. PA-1 names the
  // title, the CEFR level and the done count, and nothing else.
}

export interface LessonNodeRow {
  readonly kind: 'lesson-node';
  readonly key: string;
  readonly lessonId: string;
  readonly status: PathNodeStatus;
  /** The lesson title in the learner's locale, or null when translations has none. */
  readonly title: string | null;
  /**
   * Index among lesson nodes only, so a unit header does not take a lane.
   * Continues across units: the path is one snake, not one per unit.
   */
  readonly lessonIndex: number;
  /**
   * The dotted link from the lesson above and to the lesson below (P87), or null
   * at a unit's edge: a unit banner breaks the trail. `done` when both ends are
   * complete, so the walked part of the river reads as walked.
   */
  readonly incoming: TrailLink | null;
  readonly outgoing: TrailLink | null;
}

export interface TrailLink extends Link {
  readonly done: boolean;
}

export type PathRow = UnitHeaderRow | LessonNodeRow;

/**
 * Horizontal shift of a lesson node, from the space scale. Lane 0 is left,
 * lane 1 is centre, lane 2 is right, then it repeats. A non-integer or
 * negative index stays centred: there is no lane to put it in.
 */
export const ZIGZAG_STEP = space[8];

/**
 * The unit banner (P86): the level line, the title, the progress bar and the done
 * line, their gaps, the card's padding, and the row's vertical padding.
 */
export const UNIT_HEADER_ESTIMATE =
  (typography['label-m'].lineHeightBn ?? typography['label-m'].lineHeight) +
  (typography['title-m'].lineHeightBn ?? typography['title-m'].lineHeight) +
  (typography['body-s'].lineHeightBn ?? typography['body-s'].lineHeight) +
  space[3] +
  space[2] * 3 +
  space[5] * 2 +
  space[4] * 2;

/**
 * A lesson row's fixed height: the tallest circle (`space[12]`, the current
 * node) plus room for the trail between nodes (P87). Fixed, not a minimum, so
 * the trail's geometry holds.
 */
export const LESSON_NODE_ESTIMATE = space[12] + space[8];

/** Node radius by status, matching `PathNode`'s two disc sizes. */
export function nodeRadius(status: PathNodeStatus): number {
  return (status === 'current' ? space[12] : space[11]) / 2;
}

function link(
  upper: { readonly status: PathNodeStatus; readonly lessonIndex: number },
  lower: { readonly status: PathNodeStatus; readonly lessonIndex: number },
): TrailLink {
  return {
    fromX: zigZagOffset(upper.lessonIndex),
    toX: zigZagOffset(lower.lessonIndex),
    fromRadius: nodeRadius(upper.status),
    toRadius: nodeRadius(lower.status),
    done: upper.status === 'complete' && lower.status === 'complete',
  };
}

/**
 * FlashList 2 (the Expo 58 pin) dropped `estimatedItemSize`. This is the
 * first-frame stand-in: the taller of the two kinds (since P86 the unit
 * banner), and `getItemType` keeps their measured averages apart.
 */
export const PATH_ROW_ESTIMATE = Math.max(LESSON_NODE_ESTIMATE, UNIT_HEADER_ESTIMATE);

export function zigZagOffset(index: number): number {
  if (!Number.isInteger(index) || index < 0) return 0;
  const lane = index % 3;
  if (lane === 0) return -ZIGZAG_STEP;
  if (lane === 2) return ZIGZAG_STEP;
  return 0;
}

/** How many lessons in the unit are `complete`. Anything else is still to do. */
export function lessonsDone(lessons: readonly { readonly status: PathNodeStatus }[]): {
  readonly done: number;
  readonly total: number;
} {
  return {
    done: lessons.reduce((count, lesson) => count + (lesson.status === 'complete' ? 1 : 0), 0),
    total: lessons.length,
  };
}

/**
 * The number in "Unit N". A positive integer ordinal is the curriculum's own
 * number. Anything else falls back to the unit's place in the list, which is
 * 1-based so the first unit is Unit 1 rather than Unit 0.
 */
function unitNumber(ordinal: number, index: number): number {
  if (Number.isInteger(ordinal) && ordinal > 0) return ordinal;
  return index + 1;
}

function unitHeading(
  title: { readonly bn: string; readonly en: string } | null,
  ordinal: number,
  index: number,
  copy: Translator,
): string {
  if (title !== null) return title[copy.locale];
  return learnerCopy(copy, 'path.unit', { n: unitNumber(ordinal, index) });
}

function lessonTitle(
  title: { readonly bn: string; readonly en: string } | null,
  copy: Translator,
): string | null {
  if (title === null) return null;
  return title[copy.locale];
}

export function pathRows(units: readonly PathUnitSource[], copy: Translator): PathRow[] {
  const rows: PathRow[] = [];
  let lessonIndex = 0;
  for (const [index, unit] of units.entries()) {
    const counts = lessonsDone(unit.lessons);
    rows.push({
      kind: 'unit-header',
      key: `unit:${unit.id}`,
      unitId: unit.id,
      cefr: unit.cefr,
      heading: unitHeading(unit.title, unit.ordinal, index, copy),
      doneLabel: learnerCopy(copy, 'path.done', counts),
      done: counts.done,
      total: counts.total,
    });
    const first = lessonIndex;
    for (const [i, lesson] of unit.lessons.entries()) {
      const here = { status: lesson.status, lessonIndex: first + i };
      const above = unit.lessons[i - 1];
      const below = unit.lessons[i + 1];
      rows.push({
        kind: 'lesson-node',
        key: `lesson:${lesson.id}`,
        lessonId: lesson.id,
        status: lesson.status,
        title: lessonTitle(lesson.title, copy),
        lessonIndex: here.lessonIndex,
        incoming:
          above === undefined
            ? null
            : link({ status: above.status, lessonIndex: here.lessonIndex - 1 }, here),
        outgoing:
          below === undefined
            ? null
            : link(here, { status: below.status, lessonIndex: here.lessonIndex + 1 }),
      });
      lessonIndex += 1;
    }
  }
  return rows;
}

/** Index of the current lesson's row, or null when there is nothing to land on. */
export function currentRowIndex(
  rows: readonly PathRow[],
  currentLessonId: string | null,
): number | null {
  if (currentLessonId === null) return null;
  const index = rows.findIndex(
    (row) => row.kind === 'lesson-node' && row.lessonId === currentLessonId,
  );
  return index < 0 ? null : index;
}

export function pathRowKey(row: PathRow): string {
  return row.key;
}

export function pathRowType(row: PathRow): PathRow['kind'] {
  return row.kind;
}

export function pathRowSize(row: PathRow): number {
  return row.kind === 'unit-header' ? UNIT_HEADER_ESTIMATE : LESSON_NODE_ESTIMATE;
}
