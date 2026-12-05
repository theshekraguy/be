import { describe, expect, it } from 'vitest';
import { translate } from '@boro/i18n';
import { semantic, space, typography } from '@boro/tokens';
import { renderWithTheme } from '../../__tests__/helpers.js';
import {
  SkillRadar,
  clampRadius,
  labelOrigin,
  polygonPath,
  radarFrame,
  radarPoint,
  type SkillRadarAxis,
} from '../SkillRadar.js';

const WIDTH = space[13] * 3;

const ORDER = ['grammar', 'vocabulary', 'listening', 'speaking', 'reading', 'writing'] as const;

function rgb(hex: string): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgb(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255})`;
}

function styledText(container: HTMLElement, text: string): HTMLElement {
  const node = [...container.querySelectorAll('*')].find(
    (el) => el.textContent === text && (el as HTMLElement).style.fontSize !== '',
  );
  if (node === undefined) throw new Error(`no styled text: ${text}`);
  return node as HTMLElement;
}

function axes(locale: 'bn' | 'en'): SkillRadarAxis[] {
  return ORDER.map((name, index) => {
    const label = translate(`report.skill.${name}`, {}, { locale });
    const muted = name === 'speaking';
    return {
      id: name,
      label,
      radius: muted ? 0 : (index + 1) / ORDER.length,
      muted,
      accessibilityLabel: muted
        ? translate('report.notStarted', { skill: label }, { locale })
        : label,
    };
  });
}

describe('radar geometry', () => {
  it('clamps a radius onto the rim and refuses a chart that cannot hold its labels', () => {
    expect(clampRadius(0)).toBe(0);
    expect(clampRadius(-0.2)).toBe(0);
    expect(clampRadius(Number.NaN)).toBe(0);
    expect(clampRadius(0.4)).toBe(0.4);
    expect(clampRadius(1)).toBe(1);
    expect(clampRadius(2)).toBe(1);
    expect(radarFrame(0)).toBeNull();
    expect(radarFrame(Number.NaN)).toBeNull();
    expect(radarFrame(space[6])).toBeNull();
  });

  it('puts a full radius at the top and a zero radius on the centre', () => {
    const frame = radarFrame(WIDTH);
    expect(frame).not.toBeNull();
    if (frame === null) return;
    const top = radarPoint(0, 1, frame, ORDER.length);
    expect(top.x).toBeCloseTo(frame.cx);
    expect(top.y).toBeCloseTo(frame.cy - frame.rim);
    const centre = radarPoint(2, 0, frame, ORDER.length);
    expect(centre.x).toBeCloseTo(frame.cx);
    expect(centre.y).toBeCloseTo(frame.cy);
    expect(polygonPath([])).toBe('');
  });

  it('keeps axis labels inside the square, grammar above speaking', () => {
    const frame = radarFrame(WIDTH);
    expect(frame).not.toBeNull();
    if (frame === null) return;
    const grammar = labelOrigin(0, ORDER.length, frame);
    const speaking = labelOrigin(3, ORDER.length, frame);
    expect(grammar.top).toBeLessThan(speaking.top);
    for (let index = 0; index < ORDER.length; index += 1) {
      const origin = labelOrigin(index, ORDER.length, frame);
      expect(origin.left).toBeGreaterThanOrEqual(0);
      expect(origin.top).toBeGreaterThanOrEqual(0);
      expect(origin.left + frame.labelWidth).toBeLessThanOrEqual(frame.size + 0.5);
    }
  });
});

describe('SkillRadar', () => {
  it('draws six axes in order, with Bangla labels and a muted not-started skill', () => {
    const bn = axes('bn');
    const { getByTestId, getByLabelText, container } = renderWithTheme(
      <SkillRadar width={WIDTH} axes={bn} />,
    );
    const frame = radarFrame(WIDTH);
    expect(frame).not.toBeNull();
    if (frame === null) return;

    for (const axis of bn) {
      expect(getByLabelText(axis.accessibilityLabel)).toBeTruthy();
      expect(container.textContent).toContain(axis.label);
    }
    expect(getByLabelText(bn[3]?.accessibilityLabel ?? '')).toBeTruthy();
    expect(bn[3]?.accessibilityLabel).toBe('বলা, এখনো শুরু হয়নি');

    const speaking = styledText(container, 'বলা');
    expect(speaking.style.color).toBe(rgb(semantic.light['text/tertiary']));
    const token = typography['label-m'];
    expect(token.lineHeightBn).not.toBeNull();
    expect(speaking.style.lineHeight).toBe(`${token.lineHeightBn}px`);
    expect(speaking.style.fontSize).toBe(`${token.fontSize}px`);

    const grammar = styledText(container, 'ব্যাকরণ');
    expect(grammar.style.color).toBe(rgb(semantic.light['text/primary']));

    expect(getByTestId('skill-radar-axis-speaking').getAttribute('stroke')).toBe(
      semantic.light['text/tertiary'],
    );
    expect(getByTestId('skill-radar-axis-grammar').getAttribute('stroke')).toBe(
      semantic.light['border/strong'],
    );
    // Not started is a dashed spoke too, not only a grey name.
    expect(getByTestId('skill-radar-axis-speaking').getAttribute('stroke-dasharray')).toBe(
      `${space[1]} ${space[2]}`,
    );
    expect(getByTestId('skill-radar-axis-grammar').getAttribute('stroke-dasharray')).toBeNull();

    const polygon = getByTestId('skill-radar-polygon');
    expect(polygon.getAttribute('stroke')).toBe(semantic.light['brand/fill']);
    expect(polygon.getAttribute('fill')).toBe(semantic.light['brand/tint']);
    const points = bn.map((axis, index) => radarPoint(index, axis.radius, frame, bn.length));
    expect(polygon.getAttribute('d')).toBe(polygonPath(points));
    // No raw θ. The labels are skill names.
    expect(container.textContent).not.toMatch(/-?\d+\.\d/);
  });

  it('draws the same six labels in English', () => {
    const en = axes('en');
    const { getByLabelText, container } = renderWithTheme(<SkillRadar width={WIDTH} axes={en} />);
    expect(getByLabelText('Speaking, not started')).toBeTruthy();
    expect(container.textContent).toContain('Grammar');
    expect(container.textContent).toContain('Vocabulary');
    expect(container.textContent).toContain('Listening');
    expect(container.textContent).toContain('Reading');
    expect(container.textContent).toContain('Writing');
    expect(styledText(container, 'Speaking').style.color).toBe(
      rgb(semantic.light['text/tertiary']),
    );
  });

  it('uses the dark-theme brand stroke, still with no text on the fill', () => {
    const { getByTestId, container } = renderWithTheme(
      <SkillRadar width={WIDTH} axes={axes('bn')} />,
      { appearance: 'dark' },
    );
    const polygon = getByTestId('skill-radar-polygon');
    expect(polygon.getAttribute('stroke')).toBe(semantic.dark['brand/fill']);
    expect(polygon.getAttribute('fill')).toBe(semantic.dark['brand/tint']);
    expect(getByTestId('skill-radar-axis-speaking').getAttribute('stroke')).toBe(
      semantic.dark['text/tertiary'],
    );
    expect(styledText(container, 'বলা').style.color).toBe(rgb(semantic.dark['text/tertiary']));
  });

  it('draws no shape, only the grey dashed spokes, before any skill is practised', () => {
    const none = axes('bn').map((axis) => ({ ...axis, radius: 0, muted: true }));
    const { queryByTestId, getByTestId } = renderWithTheme(
      <SkillRadar width={WIDTH} axes={none} />,
    );
    expect(queryByTestId('skill-radar-polygon')).toBeNull();
    expect(getByTestId('skill-radar-axis-grammar').getAttribute('stroke-dasharray')).toBe(
      `${space[1]} ${space[2]}`,
    );
  });

  it('draws nothing when there are no axes or the width cannot hold the chart', () => {
    const empty = renderWithTheme(<SkillRadar width={WIDTH} axes={[]} />);
    expect(empty.container.querySelector('svg')).toBeNull();
    const narrow = renderWithTheme(<SkillRadar width={space[6]} axes={axes('en')} />);
    expect(narrow.container.querySelector('svg')).toBeNull();
  });
});
