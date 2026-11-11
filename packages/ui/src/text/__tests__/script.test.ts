import { describe, expect, it } from 'vitest';
import { hasBangla, splitScriptRuns } from '../script.js';

describe('splitScriptRuns', () => {
  it('returns a single run for single-script text', () => {
    expect(splitScriptRuns('Hello world')).toEqual([{ script: 'latin', text: 'Hello world' }]);
    expect(splitScriptRuns('আমি শিখছি')).toEqual([{ script: 'bangla', text: 'আমি শিখছি' }]);
  });

  it('splits the tagline, which is the case this exists for', () => {
    // ইলিশ/ইংলিশ is deliberate wordplay (CLAUDE.md §1) — all Bangla script, so it
    // must come back as ONE run and never be broken up.
    expect(splitScriptRuns('ইলিশ করো বড়, ইংলিশ স্কিল গড়ো')).toHaveLength(1);
  });

  it('splits a Bangla sentence with an embedded English word', () => {
    expect(splitScriptRuns('তোমার streak আজ ৭ দিন')).toEqual([
      { script: 'bangla', text: 'তোমার ' },
      { script: 'latin', text: 'streak ' },
      { script: 'bangla', text: 'আজ ৭ দিন' },
    ]);
  });

  it('keeps spaces and Latin digits inside the run they sit in', () => {
    // Splitting on these would fragment one phrase into a dozen Text nodes and put
    // a space in a different family from the word it spaces.
    expect(splitScriptRuns('XP 120 পয়েন্ট')).toEqual([
      { script: 'latin', text: 'XP 120 ' },
      { script: 'bangla', text: 'পয়েন্ট' },
    ]);
  });

  it('keeps দাড়ি with its Bangla run, not with a following Latin run', () => {
    // U+0964 is inside the Bengali range, and `04 §4.3` says Bangla prose ends in
    // দাড়ি rather than a period.
    const runs = splitScriptRuns('আমি পড়ি। Next');
    expect(runs[0]).toEqual({ script: 'bangla', text: 'আমি পড়ি। ' });
    expect(runs[1]?.script).toBe('latin');
  });

  it('keeps a joiner with its Bangla run', () => {
    // A stray ZWNJ must not open a new run; `07 §3.4` normalises input, and
    // rendering must tolerate what is already stored.
    expect(splitScriptRuns('ক‌ষ')).toHaveLength(1);
  });

  it('does not cut a surrogate pair', () => {
    const runs = splitScriptRuns('ok 🙂 হয়েছে');
    expect(runs.map((r) => r.text).join('')).toBe('ok 🙂 হয়েছে');
    expect(runs.every((r) => !r.text.includes('�'))).toBe(true);
  });

  it('round-trips: the runs always reassemble into the input', () => {
    for (const s of [
      'ইলিশ করো বড়, ইংলিশ স্কিল গড়ো',
      'Lesson 3 — শব্দভাণ্ডার',
      '৫০ XP',
      '  ',
      'a',
      'ক',
    ]) {
      expect(
        splitScriptRuns(s)
          .map((r) => r.text)
          .join(''),
      ).toBe(s);
    }
  });

  it('returns nothing for an empty string rather than an empty run', () => {
    expect(splitScriptRuns('')).toEqual([]);
  });

  it('treats text with no letters as latin, so it still has a family', () => {
    expect(splitScriptRuns('123 — ')).toEqual([{ script: 'latin', text: '123 — ' }]);
  });
});

describe('hasBangla', () => {
  it('is true for any Bangla at all, which is what picks the line height', () => {
    expect(hasBangla('Lesson 3 — শব্দ')).toBe(true);
    expect(hasBangla('৭')).toBe(true);
    expect(hasBangla('Lesson 3')).toBe(false);
    expect(hasBangla('')).toBe(false);
  });
});
