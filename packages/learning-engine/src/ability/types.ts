/** The three user-facing bands (D10). CEFR stays internal. */
export type Band = 'beginner' | 'medium' | 'advanced';

export interface PlacementResult {
  readonly band: Band;
  readonly subLevel: number;
  readonly theta: number;
  readonly itemsAnswered: number;
  readonly score: number;
  /** The learner topped out the test; the copy must be honest about the limit. */
  readonly hitCeiling: boolean;
  readonly stoppedEarly: boolean;
}
