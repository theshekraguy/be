import { describe, expect, it } from 'vitest';
import { createTranslator } from '@boro/i18n';
import { TABS, TAB_ROUTES, isTabRoute, tabPressAction } from '../tabs';

describe('tabs (04 §6.6)', () => {
  it('has the five MVP tabs in order, each with an icon and a label in both languages', () => {
    expect(TAB_ROUTES).toEqual(['index', 'path', 'review', 'forest', 'me']);
    const bn = createTranslator('bn').t;
    const en = createTranslator('en').t;
    expect(TAB_ROUTES.map((r) => bn(TABS[r].labelKey))).toEqual([
      'বাড়ি',
      'শেখো',
      'রিভিউ',
      'বন',
      'আমি',
    ]);
    expect(TAB_ROUTES.map((r) => en(TABS[r].labelKey))).toEqual([
      'Home',
      'Learn',
      'Review',
      'Forest',
      'Me',
    ]);
    for (const r of TAB_ROUTES) expect(TABS[r].icon.length).toBeGreaterThan(0);
  });

  it('knows which route names are tabs', () => {
    expect(isTabRoute('me')).toBe(true);
    expect(isTabRoute('settings')).toBe(false);
  });

  it('switches tabs, scrolls to top on a re-tap, and respects a prevented press', () => {
    expect(tabPressAction('path', 'index', false)).toBe('navigate');
    expect(tabPressAction('index', 'index', false)).toBe('scrollTop');
    expect(tabPressAction('path', 'index', true)).toBe('none');
  });
});
