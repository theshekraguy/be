/**
 * ARPAbet (CMUdict) → IPA — `21 §4`, with the standard reduction rules the founder
 * chose on 2026-11-17 (`21 §13` CSQ5):
 *
 * - unstressed `AH0` is schwa `ə`, and unstressed `ER0` is `ər`. Stressed `AH` stays
 *   `ʌ` and stressed `ER` stays `ɜr`. Without this, "beautiful" read `bjutʌfʌl`.
 * - a primary-stress mark `ˈ` opens the stressed syllable, except in a one-vowel word,
 *   where dictionaries print none (/kæt/, not /ˈkæt/). The syllable starts at the
 *   longest legal English onset before the vowel: `dɪˈstrɔɪ`, `ətˈlæntɪk`.
 *
 * `stress` is unchanged: the vowels' digits in order (1 primary, 2 secondary, 0 none).
 * An unknown phone is omitted from the IPA; a digit on it is still kept, as `21 §4`'s
 * sketch did.
 *
 * `R` is plain `r`, matching `ɜr`/`ər`, as learner dictionaries print it (`21 §4` had
 * `ɹ`, which put two symbols for one sound in one word). G is U+0261 (script g), not
 * ASCII U+0067 — a test pins it.
 */
const ARPABET_IPA: Record<string, string> = {
  AA: 'ɑ',
  AE: 'æ',
  AH: 'ʌ',
  AO: 'ɔ',
  AW: 'aʊ',
  AY: 'aɪ',
  B: 'b',
  CH: 'tʃ',
  D: 'd',
  DH: 'ð',
  EH: 'ɛ',
  ER: 'ɜr',
  EY: 'eɪ',
  F: 'f',
  G: 'ɡ',
  HH: 'h',
  IH: 'ɪ',
  IY: 'i',
  JH: 'dʒ',
  K: 'k',
  L: 'l',
  M: 'm',
  N: 'n',
  NG: 'ŋ',
  OW: 'oʊ',
  OY: 'ɔɪ',
  P: 'p',
  R: 'r',
  S: 's',
  SH: 'ʃ',
  T: 't',
  TH: 'θ',
  UH: 'ʊ',
  UW: 'u',
  V: 'v',
  W: 'w',
  Y: 'j',
  Z: 'z',
  ZH: 'ʒ',
};

/** Unstressed forms that differ from the stressed ones. */
const UNSTRESSED_IPA: Record<string, string> = {
  AH: 'ə',
  ER: 'ər',
};

const PRIMARY_STRESS = 'ˈ';

/**
 * Consonant clusters that may open an English syllable, as space-joined ARPAbet.
 * Every single consonant except NG qualifies; these are the legal clusters.
 */
const LEGAL_CLUSTERS = new Set([
  'P R',
  'B R',
  'T R',
  'D R',
  'K R',
  'G R',
  'F R',
  'TH R',
  'SH R',
  'P L',
  'B L',
  'K L',
  'G L',
  'F L',
  'S L',
  'T W',
  'D W',
  'K W',
  'G W',
  'S W',
  'TH W',
  'S P',
  'S T',
  'S K',
  'S M',
  'S N',
  'S F',
  'P Y',
  'B Y',
  'K Y',
  'G Y',
  'M Y',
  'N Y',
  'F Y',
  'V Y',
  'HH Y',
  'S P R',
  'S T R',
  'S K R',
  'S P L',
  'S K W',
  'S P Y',
  'S K Y',
]);

const PHONE = /^([A-Z]+)([0-2])?$/;

interface Segment {
  phone: string;
  ipa: string;
  vowel: boolean;
  primary: boolean;
}

export function arpabetToIpa(arpa: readonly string[]): { ipa: string; stress: string } {
  const segments: Segment[] = [];
  let stress = '';
  for (const raw of arpa) {
    const match = PHONE.exec(raw);
    if (match === null) continue;
    const phone = match[1];
    const digit = match[2];
    if (phone === undefined) continue;
    if (digit !== undefined) stress += digit;
    const base = ARPABET_IPA[phone];
    if (base === undefined) continue;
    const ipa = digit === '0' ? (UNSTRESSED_IPA[phone] ?? base) : base;
    segments.push({ phone, ipa, vowel: digit !== undefined, primary: digit === '1' });
  }

  const markAt = primaryStressIndex(segments);
  let ipa = '';
  segments.forEach((segment, index) => {
    if (index === markAt) ipa += PRIMARY_STRESS;
    ipa += segment.ipa;
  });
  return { ipa, stress };
}

/** Where `ˈ` goes, or -1 for a one-vowel word or a word with no primary stress. */
function primaryStressIndex(segments: readonly Segment[]): number {
  if (segments.filter((s) => s.vowel).length < 2) return -1;
  const vowelAt = segments.findIndex((s) => s.primary);
  if (vowelAt === -1) return -1;

  let runStart = vowelAt;
  while (runStart > 0 && segments[runStart - 1]?.vowel === false) runStart -= 1;
  // A word-initial consonant run is all onset, whatever it holds.
  if (runStart === 0) return 0;

  for (let start = runStart; start < vowelAt; start += 1) {
    if (isLegalOnset(segments.slice(start, vowelAt).map((s) => s.phone))) return start;
  }
  return vowelAt;
}

function isLegalOnset(phones: readonly string[]): boolean {
  if (phones.length === 1) return phones[0] !== 'NG';
  return LEGAL_CLUSTERS.has(phones.join(' '));
}
