/**
 * What the results screen says, and where its buttons go.
 * Pure: the screen renders the strings and the routes.
 */
import { translate, type BnKey, type InterpolationValues, type Locale } from '@boro/i18n';
import type { CheckpointResult, HeartsState } from '@boro/schemas';

export interface Suggestion {
  readonly kind: 'lesson' | 'review' | 'mistake_ledger' | 'rest';
  readonly lessonId: string | null;
}

export interface NextStep {
  readonly href: string;
  readonly labelKey: BnKey;
}

/**
 * `review` opens the review queue. `mistake_ledger` opens the ledger (T-045c).
 * `lesson` opens that lesson, or home when the server sent no id. `rest` goes home.
 */
export function nextStep(suggestion: Suggestion): NextStep {
  if (suggestion.kind === 'review') return { href: '/review', labelKey: 'nav.review' };
  if (suggestion.kind === 'mistake_ledger') {
    return { href: '/mistakes', labelKey: 'mistakes.entry' };
  }
  if (suggestion.kind === 'lesson' && suggestion.lessonId !== null) {
    return { href: `/lesson/${suggestion.lessonId}`, labelKey: 'lesson.continue' };
  }
  return { href: '/', labelKey: 'lesson.goHome' };
}

/** Stage copy is shown only when the tree actually moved. A null tree has no stage. */
export function stageChanged(
  tree: { readonly stageBefore: number; readonly stageAfter: number } | null,
): boolean {
  return tree !== null && tree.stageBefore !== tree.stageAfter;
}

/**
 * `HeartRow` takes a number, `'unlimited'`, or null (the row hides).
 * `HeartsState` uses `enabled: false` for "hearts are off" and `hearts: null`
 * for unlimited (`02 §5.4`).
 */
export function heartRowCount(hearts: HeartsState | null): number | 'unlimited' | null {
  if (hearts === null || !hearts.enabled) return null;
  if (hearts.hearts === null) return 'unlimited';
  return hearts.hearts;
}

/** A typo is correct (`07 §3.3`). The title must not read as a miss. */
export function feedbackKey(correct: boolean, matchKind: string): BnKey {
  if (!correct) return 'lesson.wrong';
  if (matchKind === 'typo') return 'lesson.almost';
  if (matchKind === 'spelling') return 'lesson.spellingNote';
  return 'lesson.correct';
}

/** A lesson the path can name. Extra fields on `PathLesson` are ignored. */
export interface CheckpointLessonRef {
  readonly id: string;
  readonly ordinal: number;
  readonly title: { readonly bn: string; readonly en: string } | null;
}

/** The slice of `GET /v1/learn/path` the checkpoint block needs. */
export interface CheckpointPath {
  readonly units: readonly {
    readonly lessons: readonly CheckpointLessonRef[];
  }[];
}

/** One repair lesson, already labelled, ready for a secondary button. */
export interface RepairLink {
  readonly lessonId: string;
  readonly label: string;
  readonly href: string;
}

/**
 * Everything the checkpoint block renders. `null` when this lesson was not a
 * checkpoint, so an ordinary completion adds nothing.
 */
export interface CheckpointView {
  readonly heading: string;
  readonly scoreLabel: string;
  readonly passed: boolean;
  readonly outcome: string;
  readonly repairs: readonly RepairLink[];
}

function copy(key: BnKey, locale: Locale, values: InterpolationValues = {}): string {
  return translate(key, values, {
    locale,
    banglaNumerals: locale === 'bn',
  });
}

function findLesson(path: CheckpointPath, id: string): CheckpointLessonRef | null {
  for (const unit of path.units) {
    for (const lesson of unit.lessons) {
      if (lesson.id === id) return lesson;
    }
  }
  return null;
}

/**
 * The lesson's own title in the current locale. A null title falls back to
 * "Lesson {ordinal}" — the path's ordinal, not the lesson's place in the list.
 */
function repairLabel(lesson: CheckpointLessonRef, locale: Locale): string {
  if (lesson.title !== null) return lesson.title[locale];
  return copy('lesson.checkpointLesson', locale, { n: lesson.ordinal });
}

/**
 * Repair buttons, in the order `repairLessonIds` gives them (GQ25). An id the
 * path does not contain is skipped, and a repeated id is one button.
 */
function repairLinks(
  ids: readonly string[],
  path: CheckpointPath | null,
  locale: Locale,
): RepairLink[] {
  if (path === null) return [];
  const links: RepairLink[] = [];
  const seen = new Set<string>();
  for (const id of ids) {
    if (seen.has(id)) continue;
    const lesson = findLesson(path, id);
    if (lesson === null) continue;
    seen.add(id);
    links.push({
      lessonId: lesson.id,
      label: repairLabel(lesson, locale),
      href: `/lesson/${lesson.id}`,
    });
  }
  return links;
}

/**
 * The checkpoint block on the results screen (GQ25). A pass offers no repair
 * lessons — the path is never blocked, and the next-step button stays primary.
 * `path` null means the path has not loaded: the score still shows, repairs wait.
 */
export function checkpointView(
  checkpoint: CheckpointResult | null,
  path: CheckpointPath | null,
  locale: Locale,
): CheckpointView | null {
  if (checkpoint === null) return null;
  return {
    heading: copy('lesson.checkpointHeading', locale),
    scoreLabel: copy('lesson.checkpointScore', locale, { n: checkpoint.scorePercent }),
    passed: checkpoint.passed,
    outcome: copy(
      checkpoint.passed ? 'lesson.checkpointPassed' : 'lesson.checkpointFirmUp',
      locale,
    ),
    repairs: checkpoint.passed ? [] : repairLinks(checkpoint.repairLessonIds, path, locale),
  };
}
