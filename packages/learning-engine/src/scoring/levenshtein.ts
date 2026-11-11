/**
 * Levenshtein distance, two-row dynamic programming.
 *
 * Own implementation rather than a dependency: the engine must produce byte-identical
 * results on the server and on the device (CLAUDE.md §3.2), and a transitive
 * dependency that changes its tie-breaking in a patch release would silently mark a
 * learner wrong on one and right on the other.
 */
export function levenshtein(a: string, b: string): number {
  if (a === b) return 0;

  // Compare by code point, not by UTF-16 unit: a Bangla conjunct or an emoji is one
  // character to a learner and two units to `charCodeAt`. The split happens BEFORE
  // the empty-string shortcuts, because `'\u{1F600}'.length` is 2 and returning that
  // would report a one-character deletion as two edits.
  const s = [...a];
  const t = [...b];

  if (s.length === 0) return t.length;
  if (t.length === 0) return s.length;

  let prev = new Array<number>(t.length + 1);
  let curr = new Array<number>(t.length + 1);
  for (let j = 0; j <= t.length; j++) prev[j] = j;

  for (let i = 1; i <= s.length; i++) {
    curr[0] = i;
    for (let j = 1; j <= t.length; j++) {
      const cost = s[i - 1] === t[j - 1] ? 0 : 1;
      curr[j] = Math.min(
        (curr[j - 1] as number) + 1,
        (prev[j] as number) + 1,
        (prev[j - 1] as number) + cost,
      );
    }
    const swap = prev;
    prev = curr;
    curr = swap;
  }
  return prev[t.length] as number;
}

/** Normalised similarity in [0, 1]. 1 means identical. */
export function similarity(a: string, b: string): number {
  const longest = Math.max([...a].length, [...b].length);
  if (longest === 0) return 1;
  return 1 - levenshtein(a, b) / longest;
}
