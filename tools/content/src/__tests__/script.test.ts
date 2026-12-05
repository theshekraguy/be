import { describe, expect, it } from 'vitest';
import { hasForeignScript } from '../script.js';

describe('hasForeignScript', () => {
  it('allows Bangla, English, digits, punctuation and IPA marks', () => {
    expect(hasForeignScript('নৌকা')).toBe(false);
    expect(hasForeignScript('বোতল (bottle) দিয়ে ১০ বার।')).toBe(false);
    expect(hasForeignScript("নার্স — /ˈnɜːrs/, 'নার্স'")).toBe(false);
    expect(hasForeignScript('র‍্যাব')).toBe(false);
  });

  it('flags Tamil, Devanagari, Arabic and Cyrillic letters', () => {
    expect(hasForeignScript('படிয়া')).toBe(true);
    expect(hasForeignScript('কত कत')).toBe(true);
    expect(hasForeignScript('سلام')).toBe(true);
    expect(hasForeignScript('мир')).toBe(true);
  });
});
