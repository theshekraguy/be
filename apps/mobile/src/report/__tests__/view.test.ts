import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { createTranslator } from '@boro/i18n';
import { C, REPORT, REPORT_SKILL_KEYS, dailyGoalXp } from '@boro/learning-engine';
import { dataviz } from '@boro/tokens';
import {
  HEAT_LEVEL_ONE_SHARE,
  accuracyPercent,
  focusLine,
  heatFill,
  heatMapLevel,
  heatMapRows,
  progressQueryKey,
  radarAxes,
  radarCaption,
  reportQueryKey,
  reportTotals,
  resolveDailyGoalXp,
  skillRadius,
  type ReportDayInput,
  type ReportTotalsInput,
  type SkillInput,
} from '../view';

const bnDigits = createTranslator('bn', true);
const bnLatin = createTranslator('bn', false);
const en = createTranslator('en', false);

function totals(over: Partial<ReportTotalsInput> = {}): ReportTotalsInput {
  return {
    xpTotal: 40,
    daysActive: 3,
    lessonsCompleted: 2,
    minutesStudied: 25,
    reviews: 10,
    accuracy: 0.4,
    wordsLearned: 6,
    wordsMature: 1,
    streak: 4,
    ...over,
  };
}

function skills(): SkillInput[] {
  return REPORT_SKILL_KEYS.map((key, index) => ({
    key,
    theta: index === 0 ? C.ability.thetaMax : REPORT.skillPriorTheta,
    observations: key === 'speaking' ? 0 : 3,
  }));
}

describe('the daily goal and the heat level', () => {
  it('prefers progress, then the settings goal, then the regular goal', () => {
    expect(resolveDailyGoalXp(undefined, undefined)).toBe(C.goals.regular);
    expect(resolveDailyGoalXp(undefined, null)).toBe(C.goals.regular);
    expect(resolveDailyGoalXp(undefined, 'casual')).toBe(dailyGoalXp('casual'));
    expect(resolveDailyGoalXp(dailyGoalXp('intense'), 'casual')).toBe(dailyGoalXp('intense'));
    expect(resolveDailyGoalXp(0, 'serious')).toBe(dailyGoalXp('serious'));
    expect(resolveDailyGoalXp(Number.NaN, null)).toBe(C.goals.regular);
    expect(resolveDailyGoalXp(-5, 'regular')).toBe(dailyGoalXp('regular'));
    expect(resolveDailyGoalXp(C.goals.regular + 1, null)).toBe(C.goals.regular + 1);
  });

  it('is empty at no XP, then steps at half the goal and at the goal', () => {
    const goal = C.goals.regular;
    const half = goal * HEAT_LEVEL_ONE_SHARE;
    expect(heatMapLevel(0, goal)).toBe(0);
    expect(heatMapLevel(-4, goal)).toBe(0);
    expect(heatMapLevel(Number.NaN, goal)).toBe(0);
    expect(heatMapLevel(half - 1, goal)).toBe(1);
    expect(heatMapLevel(half, goal)).toBe(2);
    expect(heatMapLevel(goal - 1, goal)).toBe(2);
    expect(heatMapLevel(goal, goal)).toBe(3);
    expect(heatMapLevel(goal + 20, goal)).toBe(3);
    expect(heatMapLevel(goal, Number.NaN)).toBe(3);
    expect(heatMapLevel(goal, 0)).toBe(3);
  });

  it('paints empty as a surface and the active steps from the brand ramp', () => {
    expect(heatFill(0)).toEqual({ kind: 'token', token: 'bg/surface' });
    expect(heatFill(1)).toEqual({ kind: 'ramp', color: dataviz.sequential[1] });
    expect(heatFill(2)).toEqual({ kind: 'ramp', color: dataviz.sequential[2] });
    expect(heatFill(3)).toEqual({ kind: 'ramp', color: dataviz.sequential[3] });
  });
});

describe('θ → radius', () => {
  it('sits on the centre with no observations and on the bounds otherwise', () => {
    const span = C.ability.thetaMax - C.ability.thetaMin;
    expect(skillRadius(C.ability.thetaMax, 0)).toBe(0);
    expect(skillRadius(C.ability.thetaMax, -1)).toBe(0);
    expect(skillRadius(REPORT.skillPriorTheta, Number.NaN)).toBe(0);
    expect(skillRadius(Number.NaN, 2)).toBe(0);
    expect(skillRadius(C.ability.thetaMin, 1)).toBe(0);
    expect(skillRadius(C.ability.thetaMin - 4, 1)).toBe(0);
    expect(skillRadius(C.ability.thetaMax, 4)).toBe(1);
    expect(skillRadius(C.ability.thetaMax + 4, 4)).toBe(1);
    expect(skillRadius(0, 1)).toBeCloseTo((0 - C.ability.thetaMin) / span);
    expect(skillRadius(REPORT.skillPriorTheta, 1)).toBeCloseTo(
      (REPORT.skillPriorTheta - C.ability.thetaMin) / span,
    );
    expect(skillRadius(REPORT.skillPriorTheta, 1)).toBeGreaterThan(0);
    expect(skillRadius(REPORT.skillPriorTheta, 1)).toBeLessThan(1);
  });
});

describe('totals, the heat-map and the radar, in both languages and both numeral settings', () => {
  it('writes Bangla digits, omits a null accuracy, and never a minus', () => {
    const lines = reportTotals(totals(), bnDigits);
    expect(lines.map((line) => line.id)).toEqual([
      'xp',
      'daysActive',
      'lessons',
      'minutes',
      'reviews',
      'accuracy',
      'wordsLearned',
      'wordsMature',
      'streak',
    ]);
    expect(lines.find((line) => line.id === 'xp')).toEqual({
      id: 'xp',
      label: 'XP',
      value: '৪০',
    });
    expect(lines.find((line) => line.id === 'accuracy')?.value).toBe('৪০%');
    expect(lines.find((line) => line.id === 'streak')?.label).toBe('স্ট্রিক');

    const hidden = reportTotals(totals({ reviews: 0, accuracy: null }), bnDigits);
    expect(hidden.map((line) => line.id)).not.toContain('accuracy');

    const loss = reportTotals(
      totals({ xpTotal: -4, streak: -2, minutesStudied: Number.NaN, accuracy: -0.2 }),
      bnDigits,
    );
    expect(loss.map((line) => line.value).join(' ')).not.toMatch(/-|−/);
    expect(loss.find((line) => line.id === 'xp')?.value).toBe('০');
    expect(loss.find((line) => line.id === 'accuracy')?.value).toBe('০%');
  });

  it('rounds accuracy to a whole percent and clamps it to 0–100', () => {
    expect(accuracyPercent(null)).toBeNull();
    expect(accuracyPercent(0)).toBe(0);
    expect(accuracyPercent(0.994)).toBe(99);
    expect(accuracyPercent(0.996)).toBe(100);
    expect(accuracyPercent(1.4)).toBe(100);
    expect(accuracyPercent(Number.NaN)).toBe(0);
    expect(
      reportTotals(totals({ accuracy: 0.996 }), bnDigits).find((line) => line.id === 'accuracy')
        ?.value,
    ).toBe('১০০%');
  });

  it('follows the translator for language and numerals', () => {
    expect(reportTotals(totals(), bnLatin).find((line) => line.id === 'xp')?.value).toBe('40');
    expect(reportTotals(totals(), en).find((line) => line.id === 'xp')?.value).toBe('40');
    expect(reportTotals(totals(), en).find((line) => line.id === 'minutes')?.label).toBe(
      'Minutes studied',
    );
    expect(reportTotals(totals(), en).find((line) => line.id === 'accuracy')?.value).toBe('40%');
    expect(reportTotals(totals(), bnLatin).find((line) => line.id === 'daysActive')?.label).toBe(
      'সক্রিয় দিন',
    );

    const days: readonly ReportDayInput[] = [{ date: '2026-03-22', xp: 12 }];
    const bnCell = heatMapRows(days, C.goals.regular, bnDigits)[0]?.slots[0];
    const latinCell = heatMapRows(days, C.goals.regular, bnLatin)[0]?.slots[0];
    const enCell = heatMapRows(days, C.goals.regular, en)[0]?.slots[0];
    expect(bnCell).toMatchObject({ kind: 'day', level: 1, label: '২২ মার্চ ২০২৬-এ ১২ XP' });
    expect(latinCell).toMatchObject({ kind: 'day', label: '22 মার্চ 2026-এ 12 XP' });
    expect(enCell).toMatchObject({ kind: 'day', level: 1, label: '22 Mar 2026: 12 XP' });

    const axes = radarAxes(skills(), bnDigits);
    expect(axes.map((axis) => axis.id)).toEqual([...REPORT_SKILL_KEYS]);
    const speaking = axes.find((axis) => axis.id === 'speaking');
    expect(speaking).toMatchObject({
      radius: 0,
      muted: true,
      label: 'বলা',
      accessibilityLabel: 'বলা, এখনো শুরু হয়নি',
    });
    const grammar = axes.find((axis) => axis.id === 'grammar');
    expect(grammar?.muted).toBe(false);
    expect(grammar?.radius).toBe(1);
    expect(grammar?.accessibilityLabel).toBe('ব্যাকরণ');
    expect(grammar?.accessibilityLabel).not.toContain(String(C.ability.thetaMax));

    expect(radarAxes(skills(), en).find((axis) => axis.id === 'speaking')?.accessibilityLabel).toBe(
      'Speaking, not started',
    );
    expect(radarAxes(skills(), bnLatin).find((axis) => axis.id === 'listening')?.label).toBe(
      'শোনা',
    );
    expect(skillRadius(C.ability.thetaMax, 1)).toBe(1);

    expect(focusLine(null, bnDigits)).toBeNull();
    expect(focusLine('listening', bnDigits)).toBe('এরপর এটায় মন দাও: শোনা');
    expect(focusLine('listening', bnLatin)).toBe('এরপর এটায় মন দাও: শোনা');
    expect(focusLine('listening', en)).toBe('Focus next on: Listening');
  });

  it('keeps the server order, pads a short row, and treats a missing skill as not started', () => {
    const month = Array.from({ length: REPORT.monthDays }, (_, index) => ({
      date: `2026-01-${String(index + 1).padStart(2, '0')}`,
      xp: index === 0 ? -3 : 0,
    }));
    const rows = heatMapRows(month, C.goals.regular, en);
    expect(rows).toHaveLength(Math.ceil(REPORT.monthDays / REPORT.weekDays));
    expect(rows[0]?.slots).toHaveLength(REPORT.weekDays);
    expect(rows[0]?.slots[0]).toMatchObject({ kind: 'day', level: 0, date: '2026-01-01' });
    const last = rows[rows.length - 1];
    expect(last?.slots.filter((slot) => slot.kind === 'day')).toHaveLength(
      REPORT.monthDays % REPORT.weekDays,
    );
    expect(last?.slots.filter((slot) => slot.kind === 'pad')).toHaveLength(
      REPORT.weekDays - (REPORT.monthDays % REPORT.weekDays),
    );

    const week = heatMapRows(
      [
        { date: '2026-03-01', xp: C.goals.regular },
        { date: '2026-03-02', xp: 1 },
      ],
      C.goals.regular,
      en,
    );
    expect(week).toHaveLength(1);
    expect(week[0]?.slots.every((slot) => slot.kind === 'day')).toBe(false);
    expect(week[0]?.slots[0]).toMatchObject({ level: 3 });
    expect(heatMapRows([], C.goals.regular, en)).toEqual([]);

    const reversed = [...skills()].reverse();
    expect(radarAxes(reversed, en).map((axis) => axis.id)).toEqual([...REPORT_SKILL_KEYS]);
    expect(radarAxes([], bnDigits).every((axis) => axis.muted && axis.radius === 0)).toBe(true);
  });

  it('does not read a module locale or a literal bound', () => {
    expect(reportQueryKey('week', 360)).toEqual(['me', 'report', 'week', 360]);
    expect(reportQueryKey('month', -720)).toEqual(['me', 'report', 'month', -720]);
    expect(progressQueryKey(360)).toEqual(['me', 'progress', 360]);
    const source = readFileSync(
      join(dirname(fileURLToPath(import.meta.url)), '../view.ts'),
      'utf8',
    );
    expect(source).not.toContain('DEFAULT_LOCALE');
    expect(source).not.toMatch(/-3\.5|3\.5/);
    expect(source).not.toMatch(/#[0-9A-Fa-f]{3,8}/);
  });
});

describe('radarCaption (P160)', () => {
  const axes = (muted: readonly boolean[]) => muted.map((m) => ({ muted: m }));

  it('says how the chart fills when nothing is practised yet', () => {
    expect(radarCaption(axes([true, true, true, true, true, true]), en)).toBe(
      en.t('report.radarEmpty'),
    );
    expect(radarCaption(radarAxes([], bnLatin), bnLatin)).toBe(bnLatin.t('report.radarEmpty'));
  });

  it('explains the grey names while some skill has no practice', () => {
    expect(radarCaption(axes([false, true]), en)).toBe(
      `${en.t('report.radarHint')} ${en.t('report.radarNotStarted')}`,
    );
  });

  it('keeps only the reading hint once every skill is practised', () => {
    expect(radarCaption(axes([false, false]), bnDigits)).toBe(bnDigits.t('report.radarHint'));
  });
});
