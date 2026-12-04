/**
 * What the results screen says, and where its buttons go.
 * Pure: the screen renders the strings and the routes.
 */
import type { BnKey, InterpolationValues, Translator } from '@boro/i18n';
import { treeVisual } from '@boro/learning-engine';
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
  if (suggestion.kind === 'review') return { href: '/review/session', labelKey: 'nav.review' };
  if (suggestion.kind === 'mistake_ledger') {
    return { href: '/mistakes', labelKey: 'mistakes.entry' };
  }
  if (suggestion.kind === 'lesson' && suggestion.lessonId !== null) {
    return { href: `/lesson/${suggestion.lessonId}`, labelKey: 'lesson.continue' };
  }
  return { href: '/', labelKey: 'lesson.goHome' };
}

/**
 * How a button on a finished lesson navigates. The finished lesson never stays on
 * the stack: otherwise quitting the next lesson goes back to these results, whose
 * only button opens that lesson again, and the learner cannot leave. Home already
 * sits under the lesson, so it is dismissed to rather than opened a second time.
 */
export function leaveFinishedLesson(href: string): { replace: true } | { dismissTo: true } {
  return href === '/' ? { dismissTo: true } : { replace: true };
}

/** Stage copy is shown only when the tree actually moved. A null tree has no stage. */
export function stageChanged(
  tree: { readonly stageBefore: number; readonly stageAfter: number } | null,
): boolean {
  return tree !== null && tree.stageBefore !== tree.stageAfter;
}

/** The growth the celebration shows: the sprite scale before and after this lesson's GP. */
export interface TreeGrowth {
  readonly fromScale: number;
  readonly toScale: number;
  readonly stageUp: boolean;
}

/**
 * From the ledger figures, through the engine's one growth curve, so the
 * celebration can never disagree with the forest (I4: it only ever grows).
 */
export function treeGrowth(tree: {
  readonly gpBefore: number;
  readonly gpAfter: number;
  readonly stageBefore: number;
  readonly stageAfter: number;
}): TreeGrowth {
  const before = treeVisual(tree.gpBefore).scale;
  const after = treeVisual(Math.max(tree.gpBefore, tree.gpAfter)).scale;
  return { fromScale: before, toScale: after, stageUp: stageChanged(tree) };
}

export type RewardTileKind = 'pearls' | 'streak' | 'gp';

/** One reward tile under the XP: what it shows and what it says aloud. */
export interface RewardTile {
  readonly kind: RewardTileKind;
  readonly icon: 'pearl' | 'flame' | 'tree';
  readonly value: number;
  readonly labelKey: BnKey;
  /** The whole sentence, for the screen reader. */
  readonly spokenKey: BnKey;
  readonly spokenValues: InterpolationValues;
}

/**
 * The tiles, in a fixed order. GP only when the lesson grew a tree. A zero is
 * shown, not hidden: "0 pearls" is information, and a tile that comes and goes
 * moves the others around.
 */
export function rewardTiles(data: {
  readonly pearls: number;
  readonly streak: { readonly currentLength: number };
  readonly tree: { readonly gpAwarded: number } | null;
}): RewardTile[] {
  const tiles: RewardTile[] = [
    {
      kind: 'pearls',
      icon: 'pearl',
      value: data.pearls,
      labelKey: 'lesson.stat.pearls',
      spokenKey: 'lesson.pearlsEarned',
      spokenValues: { count: data.pearls },
    },
    {
      kind: 'streak',
      icon: 'flame',
      value: data.streak.currentLength,
      labelKey: 'lesson.stat.streak',
      spokenKey: 'streak.days',
      spokenValues: { count: data.streak.currentLength },
    },
  ];
  if (data.tree !== null) {
    tiles.push({
      kind: 'gp',
      icon: 'tree',
      value: data.tree.gpAwarded,
      labelKey: 'lesson.stat.gp',
      spokenKey: 'lesson.gpEarned',
      spokenValues: { gp: data.tree.gpAwarded },
    });
  }
  return tiles;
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

function copy(tr: Translator, key: BnKey, values: InterpolationValues = {}): string {
  return tr.t(key, values);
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
function repairLabel(lesson: CheckpointLessonRef, tr: Translator): string {
  if (lesson.title !== null) return lesson.title[tr.locale];
  return copy(tr, 'lesson.checkpointLesson', { n: lesson.ordinal });
}

/**
 * Repair buttons, in the order `repairLessonIds` gives them (GQ25). An id the
 * path does not contain is skipped, and a repeated id is one button.
 */
function repairLinks(
  ids: readonly string[],
  path: CheckpointPath | null,
  tr: Translator,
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
      label: repairLabel(lesson, tr),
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
  tr: Translator,
): CheckpointView | null {
  if (checkpoint === null) return null;
  return {
    heading: copy(tr, 'lesson.checkpointHeading'),
    scoreLabel: copy(tr, 'lesson.checkpointScore', { n: checkpoint.scorePercent }),
    passed: checkpoint.passed,
    outcome: copy(tr, checkpoint.passed ? 'lesson.checkpointPassed' : 'lesson.checkpointFirmUp'),
    repairs: checkpoint.passed ? [] : repairLinks(checkpoint.repairLessonIds, path, tr),
  };
}
