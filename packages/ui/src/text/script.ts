/**
 * Script segmentation.
 *
 * `04 §4.1` says a mixed-script run should use `fontFamily: 'Inter, HindSiliguri'`
 * so Bangla glyphs resolve correctly. That is a CSS font stack, and React Native has
 * no such thing — one `Text` node carries exactly one family. Left alone, Bangla
 * inside a Latin-family run falls to whatever the OS picks, which loses
 * `lineHeightBn` and varies between Android versions.
 *
 * So we do in RN what the stack does on web: split the string into script runs and
 * give each its own family. This matters constantly in this product — the tagline
 * itself is "ইলিশ করো বড়, ইংলিশ স্কিল গড়ো", and Bangla UI copy routinely embeds
 * English words.
 */

export type Script = 'bangla' | 'latin';

export interface ScriptRun {
  readonly script: Script;
  readonly text: string;
}

/**
 * Bengali block, plus the two supplements Bangla actually uses:
 * - U+0980–U+09FE: the block itself, including Bangla digits ০–৯ and ৳
 * - U+200C/U+200D: ZWNJ/ZWJ, which belong to the Bangla run that contains them
 *   (`07 §3.4` normalises these on input, but rendering must not split on one)
 */
function isBangla(cp: number): boolean {
  return (cp >= 0x0980 && cp <= 0x09fe) || cp === 0x200c || cp === 0x200d;
}

/**
 * Characters that belong to whichever run they sit in: spaces, ASCII punctuation,
 * Latin digits. Splitting on these would fragment "৫ টা (five)" into six runs and
 * put a space in a different family from the word it spaces.
 *
 * দাড়ি (।, U+0964) and its double form are in here too. They are the Bangla full
 * stop (`04 §4.3`) but they live in the DEVANAGARI block, not the Bengali one — so
 * treating them as neutral is what keeps "আমি পড়ি। Next" from putting the Bangla
 * full stop in Inter. Neutral rather than Bangla, because the script of a line is
 * decided by its letters, not its punctuation.
 */
function isNeutral(ch: string): boolean {
  return /[\s0-9!-/:-@[-`{-~\u00a0-\u00bf\u0964\u0965\u2010-\u201f\u2026]/.test(ch);
}

/**
 * Splits text into runs by script. Neutral characters join the current run, so a
 * single-script string always comes back as exactly one run.
 *
 * An empty string returns an empty array: there is nothing to render, and a run with
 * no text would still cost a `Text` node.
 */
export function splitScriptRuns(text: string): ScriptRun[] {
  if (text.length === 0) return [];

  const runs: ScriptRun[] = [];
  let current: Script | null = null;
  let buffer = '';
  // Iterate by code point, not UTF-16 unit: a surrogate pair must not be cut.
  for (const ch of text) {
    const cp = ch.codePointAt(0) ?? 0;
    if (isNeutral(ch)) {
      buffer += ch;
      continue;
    }
    const script: Script = isBangla(cp) ? 'bangla' : 'latin';
    if (current === null) {
      current = script;
    } else if (script !== current) {
      runs.push({ script: current, text: buffer });
      current = script;
      buffer = '';
    }
    buffer += ch;
  }
  // Leading neutrals with no letter at all (" ", "123") have no script of their own.
  runs.push({ script: current ?? 'latin', text: buffer });
  return runs;
}

/** True if the text contains any Bangla — which decides the line height. */
export function hasBangla(text: string): boolean {
  for (const ch of text) {
    if (isBangla(ch.codePointAt(0) ?? 0)) return true;
  }
  return false;
}
