/**
 * English answer normalisation — `07 §3.1`.
 *
 * Every difference this strips is one a learner should not be marked wrong for:
 * a smart quote from a phone keyboard, an en dash, a trailing full stop, a double
 * space. What it deliberately does NOT strip is anything that changes the word.
 */
export function normalizeEn(s: string): string {
  return (
    s
      .normalize('NFKC')
      .toLowerCase()
      // Smart quotes to straight — phone keyboards produce these by default.
      .replace(/[‘’‛]/g, "'")
      .replace(/[“”]/g, '"')
      .replace(/[–—]/g, '-')
      // Terminal and separating punctuation. The apostrophe is NOT in this set:
      // "dont" and "don't" are a real spelling difference, caught by fuzzy matching
      // as a typo rather than silently accepted as exact.
      .replace(/[.,!?;:"“”]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
  );
}

/** Tokens for a sequence comparison (`tap_build`, `order_paragraph`). */
export function tokenizeEn(s: string): string[] {
  const n = normalizeEn(s);
  return n.length === 0 ? [] : n.split(' ');
}
