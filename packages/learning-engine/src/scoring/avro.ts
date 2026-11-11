/**
 * Avro-style phonetic romanised Bangla → Unicode Bangla.
 *
 * `07 §3.4` requires romanised input to be accepted: a learner who types
 * "ami bhat khai" has demonstrated exactly the same knowledge as one who typed
 * "আমি ভাত খাই", and marking the first wrong is how you lose that learner.
 *
 * This is written here rather than taken as a dependency for the usual engine reason
 * (CLAUDE.md §3.2): the device and the server must transliterate identically, and a
 * dependency that revises its mapping in a patch release makes the same answer right
 * in one place and wrong in the other.
 *
 * SCOPE, deliberately narrow. This is not a full Avro implementation — it does not
 * need to be, because its output is only ever fed through `canonicalizeBn`, which
 * already collapses ি/ী, ু/ূ, ন/ণ and শ/ষ/স. So the mapping aims at the common
 * consonant and vowel inventory and lets the equivalence classes absorb the rest.
 * Anything it transliterates imperfectly still has three other paths to a match
 * (exact, canonical, fuzzy) before a learner is told they are wrong.
 */

/** Consonant clusters and consonants, longest first so `kkh` beats `kh` beats `k`. */
const CONSONANTS: ReadonlyArray<readonly [string, string]> = [
  ['kkh', 'ক্ষ'],
  ['NGg', 'ঙ্গ'],
  ['chh', 'ছ'],
  ['jh', 'ঝ'],
  ['bh', 'ভ'],
  ['dh', 'ধ'],
  ['Dh', 'ঢ'],
  ['th', 'থ'],
  ['Th', 'ঠ'],
  ['ph', 'ফ'],
  ['gh', 'ঘ'],
  ['kh', 'খ'],
  ['ch', 'চ'],
  ['sh', 'শ'],
  ['Sh', 'ষ'],
  ['ng', 'ং'],
  ['NG', 'ঙ'],
  ['nk', 'ঙ্ক'],
  ['rr', 'ড়'],
  ['Rh', 'ঢ়'],
  ['k', 'ক'],
  ['g', 'গ'],
  ['c', 'চ'],
  ['j', 'জ'],
  ['J', 'য'],
  ['T', 'ট'],
  ['D', 'ড'],
  ['N', 'ণ'],
  ['t', 'ত'],
  ['d', 'দ'],
  ['n', 'ন'],
  ['p', 'প'],
  ['f', 'ফ'],
  ['b', 'ব'],
  ['v', 'ভ'],
  ['m', 'ম'],
  ['z', 'জ'],
  ['r', 'র'],
  ['l', 'ল'],
  ['s', 'স'],
  ['S', 'শ'],
  ['h', 'হ'],
  ['y', 'য়'],
  ['Y', 'য়'],
  ['w', 'ও'],
  ['q', 'ক'],
  ['x', 'ক্স'],
];

/** Independent vowel forms, used at the start of a syllable. */
const VOWELS_INDEPENDENT: ReadonlyArray<readonly [string, string]> = [
  ['OI', 'ঐ'],
  ['OU', 'ঔ'],
  ['oi', 'ঐ'],
  ['ou', 'ঔ'],
  ['aa', 'আ'],
  ['ee', 'ঈ'],
  ['ii', 'ঈ'],
  ['oo', 'উ'],
  ['uu', 'ঊ'],
  ['rri', 'ঋ'],
  ['a', 'আ'],
  ['A', 'আ'],
  ['i', 'ই'],
  ['I', 'ঈ'],
  ['u', 'উ'],
  ['U', 'ঊ'],
  ['e', 'এ'],
  ['E', 'এ'],
  ['O', 'ও'],
  ['o', 'অ'],
];

/** Dependent vowel signs (kar), used after a consonant. */
const VOWELS_DEPENDENT: ReadonlyArray<readonly [string, string]> = [
  ['OI', 'ৈ'],
  ['OU', 'ৌ'],
  ['oi', 'ৈ'],
  ['ou', 'ৌ'],
  ['aa', 'া'],
  ['ee', 'ী'],
  ['ii', 'ী'],
  ['oo', 'ু'],
  ['uu', 'ূ'],
  ['rri', 'ৃ'],
  ['a', 'া'],
  ['A', 'া'],
  ['i', 'ি'],
  ['I', 'ী'],
  ['u', 'ু'],
  ['U', 'ূ'],
  ['e', 'ে'],
  ['E', 'ে'],
  ['O', 'ো'],
  // Bare `o` after a consonant is the inherent vowel: it adds nothing.
  ['o', ''],
];

const HASANTA = '্';

function matchAt(
  table: ReadonlyArray<readonly [string, string]>,
  s: string,
  i: number,
): readonly [string, string] | null {
  for (const entry of table) {
    if (s.startsWith(entry[0], i)) return entry;
  }
  return null;
}

/**
 * Transliterates romanised Bangla. Input that is not romanised Bangla comes back
 * largely unchanged, which is fine: the caller only tries this path when the input is
 * pure ASCII letters, and compares the result rather than trusting it.
 */
export function avroToUnicode(input: string): string {
  let out = '';
  let i = 0;
  // Whether the previous emitted glyph was a consonant, which decides between an
  // independent vowel and a dependent kar, and whether a hasanta is needed.
  let afterConsonant = false;

  while (i < input.length) {
    const ch = input[i] as string;

    if (/\s/.test(ch)) {
      out += ch;
      afterConsonant = false;
      i += 1;
      continue;
    }

    // Avro's syllable separator. It emits nothing and breaks the consonant run, so a
    // following vowel takes its independent form: "b'i" is বই, not বৈ.
    if (ch === "'" || ch === '`') {
      afterConsonant = false;
      i += 1;
      continue;
    }

    // `o` immediately after a consonant suppresses the hasanta that would otherwise
    // join a following consonant: "kolom" is ক-ো-ল-ো-ম, not ক্ল্ম.
    const consonant = matchAt(CONSONANTS, input, i);
    if (consonant !== null) {
      // Two consonants in a row form a conjunct, joined by hasanta.
      if (afterConsonant) out += HASANTA;
      out += consonant[1];
      afterConsonant = true;
      i += consonant[0].length;
      continue;
    }

    const vowel = matchAt(afterConsonant ? VOWELS_DEPENDENT : VOWELS_INDEPENDENT, input, i);
    if (vowel !== null) {
      out += vowel[1];
      afterConsonant = false;
      i += vowel[0].length;
      continue;
    }

    // Anything unrecognised passes through. `canonicalizeBn` and the fuzzy pass get
    // the next look at it.
    out += ch;
    afterConsonant = false;
    i += 1;
  }

  return out.normalize('NFC');
}

/** Whether an input looks like romanised Bangla rather than Bangla script. */
export function looksRomanised(s: string): boolean {
  return /^[a-zA-Z\s'`\-]+$/.test(s) && s.trim().length > 0;
}

/**
 * Ambiguities that romanised Bangla genuinely has, where one spelling has more than
 * one correct reading. These are not transliterator bugs to fix — they are properties
 * of phonetic input, and the only honest handling is to accept any reading.
 *
 * `ch`  — Avro distinguishes চ (`ch`) from ছ (`chh`), but learners write both as
 *         "ch": "mach" for মাছ is at least as common as "machh".
 * `o$`  — a trailing `o` is the inherent vowel in Avro (ভাল) but learners mean ো
 *         just as often ("bhalo" for ভালো).
 * `Coi` — after a consonant, "oi" can be the ৈ kar (বৈ) or consonant plus the
 *         independent vowel ই (বই). Both are real words.
 */
const AMBIGUITIES: ReadonlyArray<{ readonly pattern: RegExp; readonly alternative: string }> = [
  { pattern: /ch/g, alternative: 'chh' },
  { pattern: /o$/, alternative: 'O' },
  { pattern: /oi/g, alternative: "'i" },
  { pattern: /ou/g, alternative: "'u" },
];

/** Keeps the candidate set bounded: 2^4 readings is plenty, 2^12 is a hang. */
const MAX_CANDIDATES = 16;

/**
 * Every Bangla reading of a romanised input, the plain transliteration first.
 *
 * The caller accepts the answer if ANY candidate matches the target, which is the
 * right trade: a learner typing phonetically has demonstrated the knowledge under
 * assessment, and `07 §3.4` is explicit that a Bangla spelling slip must never be
 * marked wrong when the skill being tested is English.
 */
export function avroCandidates(input: string): string[] {
  let spellings = [input];

  for (const { pattern, alternative } of AMBIGUITIES) {
    const next: string[] = [];
    for (const s of spellings) {
      next.push(s);
      // `replace` with a `g` regex rewrites every occurrence at once. That is the
      // common case and keeps the set small; a word with two ambiguous clusters is
      // rare enough not to warrant the combinatorial version.
      const swapped = s.replace(pattern, alternative);
      if (swapped !== s) next.push(swapped);
    }
    spellings = next.slice(0, MAX_CANDIDATES);
  }

  const seen = new Set<string>();
  const out: string[] = [];
  for (const s of spellings) {
    const unicode = avroToUnicode(s);
    if (seen.has(unicode)) continue;
    seen.add(unicode);
    out.push(unicode);
  }
  return out;
}
