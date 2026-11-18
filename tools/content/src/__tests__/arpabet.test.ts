import { describe, expect, it } from 'vitest';
import { arpabetToIpa } from '../arpabet.js';

const ipa = (phones: string): string => arpabetToIpa(phones.split(' ')).ipa;

describe('arpabetToIpa — 21 §4 with CSQ5', () => {
  it('reduces unstressed AH and ER, and keeps the stressed forms', () => {
    // beautiful, water, better
    expect(ipa('B Y UW1 T AH0 F AH0 L')).toBe('ˈbjutəfəl');
    expect(ipa('W AO1 T ER0')).toBe('ˈwɔtər');
    expect(ipa('B EH1 T ER0')).toBe('ˈbɛtər');
    // stressed AH / ER: but, bird
    expect(ipa('B AH1 T')).toBe('bʌt');
    expect(ipa('B ER1 D')).toBe('bɜrd');
  });

  it('keeps stress digits in order', () => {
    expect(arpabetToIpa(['B', 'AH0', 'T', 'ER1'])).toEqual({
      ipa: 'bəˈtɜr',
      stress: '01',
    });
  });

  it('prints no stress mark on a one-vowel word or a word with no primary', () => {
    expect(ipa('S T R AO1 NG')).toBe('strɔŋ');
    expect(ipa('DH AH0')).toBe('ðə');
    expect(ipa('AH0 B AW2 T')).toBe('əbaʊt');
  });

  it('opens the stressed syllable at the longest legal onset', () => {
    // about: a single-consonant onset
    expect(ipa('AH0 B AW1 T')).toBe('əˈbaʊt');
    // destroy: s-t-r is one onset
    expect(ipa('D IH0 S T R OY1')).toBe('dɪˈstrɔɪ');
    // atlantic: t-l is not an English onset, so the syllable starts at l
    expect(ipa('AH0 T L AE1 N T IH0 K')).toBe('ətˈlæntɪk');
    // extra: stress on the first vowel puts the mark at the start
    expect(ipa('EH1 K S T R AH0')).toBe('ˈɛkstrə');
    // a word-initial cluster is all onset
    expect(ipa('S T R AO1 NG ER0')).toBe('ˈstrɔŋər');
  });

  it('never opens a syllable with NG', () => {
    expect(ipa('S IH0 NG ER1')).toBe('sɪŋˈɜr');
  });

  it('maps a two-letter phone, including its stress digit', () => {
    expect(arpabetToIpa(['CH1', 'IH0', 'N'])).toEqual({
      ipa: 'ˈtʃɪn',
      stress: '10',
    });
    expect(ipa('NG')).toBe('ŋ');
  });

  it('drops an unknown phone from the IPA but keeps its stress digit', () => {
    expect(arpabetToIpa(['QQ'])).toEqual({ ipa: '', stress: '' });
    expect(arpabetToIpa(['AH1', 'QQ0', 'B'])).toEqual({ ipa: 'ʌb', stress: '10' });
  });

  it('skips a token that is not an ARPAbet phone', () => {
    expect(arpabetToIpa(['AH3', 'nope', ''])).toEqual({ ipa: '', stress: '' });
    expect(arpabetToIpa([])).toEqual({ ipa: '', stress: '' });
  });

  it('uses the IPA script g, not ASCII g', () => {
    expect(ipa('G').codePointAt(0)).toBe(0x0261);
  });
});
