import { compareLemmas } from './text.js';

/** `21 §3` rule 5. `rejectReasons` keys are alphabetical so the file is byte-stable. */
export interface StageReport {
  in: number;
  out: number;
  rejected: number;
  rejectReasons: Record<string, number>;
}

export function buildReport(
  inputCount: number,
  outputCount: number,
  reasons: readonly string[],
): StageReport {
  const counts = new Map<string, number>();
  for (const reason of reasons) {
    counts.set(reason, (counts.get(reason) ?? 0) + 1);
  }
  const rejectReasons: Record<string, number> = {};
  for (const [key, count] of [...counts.entries()].sort((left, right) =>
    compareLemmas(left[0], right[0]),
  )) {
    rejectReasons[key] = count;
  }
  return {
    in: inputCount,
    out: outputCount,
    rejected: reasons.length,
    rejectReasons,
  };
}

export interface Normalised<T> {
  rows: T[];
  report: StageReport;
}
