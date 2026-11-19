import type { Band, PlacementResult } from './types.js';

/**
 * Placement, v0.1 — `20 §6.2`. Fixed, not adaptive.
 *
 * The full plan uses 2PL IRT with maximum-information selection (`07 §4.3`). That
 * needs calibrated item parameters, and at launch there is no response data — so
 * every `irt_difficulty` would be a guess and the adaptivity would be theatre. The
 * real IRT functions stay in `./irt.ts`; once there are ~200 responses per item,
 * `07 §4.4`'s calibration job runs and adaptive placement switches on. That is the
 * moment v0.1's data starts paying for v0.2's quality.
 */

/** 15 hand-ordered items, easy → hard, 3 per difficulty step. */
export const PLACEMENT_ITEM_COUNT = 15;

/** Stop early rather than batter a true beginner with twelve more hard items. */
export const EARLY_STOP_CONSECUTIVE_WRONG = 3;

const BANDS: readonly {
  readonly maxScore: number;
  readonly subLevel: number;
  readonly theta: number;
}[] = [
  { maxScore: 3, subLevel: 1, theta: -2.0 },
  { maxScore: 6, subLevel: 2, theta: -1.5 },
  { maxScore: 9, subLevel: 3, theta: -1.0 },
  { maxScore: 12, subLevel: 4, theta: -0.6 },
  { maxScore: PLACEMENT_ITEM_COUNT, subLevel: 5, theta: -0.3 },
];

export function placeSimple(correctByStep: readonly boolean[]): PlacementResult {
  const answered = correctByStep.slice(0, PLACEMENT_ITEM_COUNT);

  // The early stop has to be detected from the answer sequence, not assumed from its
  // length: a learner can get three wrong in a row and then be stopped, and a learner
  // can also simply abandon the test.
  let consecutiveWrong = 0;
  let stopIndex = answered.length;
  for (let i = 0; i < answered.length; i++) {
    consecutiveWrong = answered[i] === true ? 0 : consecutiveWrong + 1;
    if (consecutiveWrong >= EARLY_STOP_CONSECUTIVE_WRONG) {
      stopIndex = i + 1;
      break;
    }
  }
  const counted = answered.slice(0, stopIndex);
  const score = counted.filter(Boolean).length;

  const bracket = BANDS.find((b) => score <= b.maxScore) ?? BANDS[BANDS.length - 1];
  const chosen = bracket as { maxScore: number; subLevel: number; theta: number };

  return {
    // Note the ceiling: v0.1 places EVERYONE inside Beginner, because Beginner is all
    // the content there is. Shipping a placement test that promises levels you do not
    // have is worse than admitting the limit — the learner is told honestly:
    // "তুমি এই কোর্সের জন্য তৈরি — Medium লেভেল শীঘ্রই আসছে।"
    band: 'beginner',
    subLevel: chosen.subLevel,
    theta: chosen.theta,
    itemsAnswered: counted.length,
    score,
    hitCeiling: score === PLACEMENT_ITEM_COUNT,
    stoppedEarly: stopIndex < answered.length || consecutiveWrong >= EARLY_STOP_CONSECUTIVE_WRONG,
  };
}

/**
 * Whether a placement is over after these answers (AQ19): every item answered, or the
 * early stop. `itemCount` is the form's real length — a form shorter than
 * `PLACEMENT_ITEM_COUNT` ends when it runs out.
 */
export function placementFinished(correctByStep: readonly boolean[], itemCount: number): boolean {
  if (correctByStep.length >= Math.min(itemCount, PLACEMENT_ITEM_COUNT)) return true;
  return placeSimple(correctByStep).stoppedEarly;
}

export interface LearnerLevel {
  readonly band: Band;
  readonly subLevel: number;
  readonly theta: number;
}

const BAND_ORDER: Readonly<Record<Band, number>> = { beginner: 0, medium: 1, advanced: 2 };

/**
 * The level to keep after a placement (AQ19). Placement never LOWERS a level the
 * learner already holds — the rank insignia never goes down (`04 §1.2.2`, I4). At an
 * equal or higher level the placed one wins, so its fresher θ is kept.
 */
export function levelAfterPlacement(current: LearnerLevel, placed: LearnerLevel): LearnerLevel {
  const c = BAND_ORDER[current.band] * 10 + current.subLevel;
  const p = BAND_ORDER[placed.band] * 10 + placed.subLevel;
  return p >= c ? placed : current;
}
