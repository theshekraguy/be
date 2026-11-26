import { describe, expect, it } from 'vitest';
import { bn } from '@boro/i18n';
import { semantic, space, typography } from '@boro/tokens';
import { LocaleProvider } from '../../i18n/LocaleProvider.js';
import { renderWithTheme } from '../../__tests__/helpers.js';
import {
  RANK_INSIGNIA_SIZES,
  RANK_PIPS_OF,
  RankInsignia,
  type HilshaRank,
  type RankPips,
} from '../RankInsignia.js';
import { RANK_SILHOUETTES } from '../rankSilhouettes.js';

const RANKS = [1, 2, 3, 4] as const satisfies readonly HilshaRank[];

const BAND: Record<HilshaRank, 'rank/beginner' | 'rank/medium' | 'rank/advanced'> = {
  1: 'rank/beginner',
  2: 'rank/beginner',
  3: 'rank/medium',
  4: 'rank/advanced',
};

/** Control-point span of a silhouette. Cubic curves stay inside their controls. */
function verticalSpan(d: string): number {
  const tokens = d.match(/[MLCZ]|-?\d+(?:\.\d+)?/g) ?? [];
  const ys: number[] = [];
  let i = 0;
  while (i < tokens.length) {
    const command = tokens[i];
    if (command === 'Z') {
      i += 1;
      continue;
    }
    if (command === 'M' || command === 'L') {
      ys.push(Number(tokens[i + 2]));
      i += 3;
      continue;
    }
    if (command === 'C') {
      ys.push(Number(tokens[i + 2]), Number(tokens[i + 4]), Number(tokens[i + 6]));
      i += 7;
      continue;
    }
    i += 1;
  }
  return Math.max(...ys) - Math.min(...ys);
}

function circles(container: HTMLElement): Element[] {
  return [...container.querySelectorAll('circle')];
}

/** The name sits inside `aria-hidden`, so role queries skip it. The style is on the text node. */
function styledText(container: HTMLElement, text: string): HTMLElement {
  const node = [...container.querySelectorAll('*')].find(
    (el) => el.textContent === text && (el as HTMLElement).style.fontSize !== '',
  );
  if (node === undefined) throw new Error(`no styled text: ${text}`);
  return node as HTMLElement;
}

describe('rank silhouettes', () => {
  it('grows the flank from stage 1 to stage 4, and only stage 4 has a gill', () => {
    const spans = RANKS.map((rank) => verticalSpan(RANK_SILHOUETTES[rank].body));
    expect(spans[0]).toBeLessThan(spans[1] ?? 0);
    expect(spans[1]).toBeLessThan(spans[2] ?? 0);
    expect(spans[2]).toBeLessThan(spans[3] ?? 0);
    expect(new Set(RANKS.map((rank) => RANK_SILHOUETTES[rank].body)).size).toBe(RANKS.length);
    expect(RANK_SILHOUETTES[1].gill).toBeUndefined();
    expect(RANK_SILHOUETTES[4].gill).toBeTruthy();
  });
});

describe('RankInsignia', () => {
  it('draws each rank in its band colour, and a gold gill rim only on stage 4', () => {
    for (const rank of RANKS) {
      const { container, getAllByRole } = renderWithTheme(
        <RankInsignia rank={rank} pips={1} size="lg" />,
      );
      expect(getAllByRole('img')).toHaveLength(1);
      const paths = container.querySelectorAll('path');
      expect(paths[0]?.getAttribute('d'), `rank ${rank}`).toBe(RANK_SILHOUETTES[rank].body);
      expect(paths[0]?.getAttribute('fill'), `rank ${rank}`).toBe(semantic.light[BAND[rank]]);
      if (rank === 4) {
        expect(paths[1]?.getAttribute('d')).toBe(RANK_SILHOUETTES[4].gill);
        expect(paths[1]?.getAttribute('fill')).toBe('none');
        expect(paths[1]?.getAttribute('stroke')).toBe(semantic.light['reward/fill']);
        expect(paths[1]?.getAttribute('stroke-width')).toBe(String(space[2]));
      } else {
        expect(paths, `rank ${rank}`).toHaveLength(1);
      }
    }
  });

  it('uses the dark-theme band and the dark gold rim, with no text on the gold', () => {
    const { container } = renderWithTheme(<RankInsignia rank={4} pips={5} size="lg" />, {
      appearance: 'dark',
    });
    const paths = container.querySelectorAll('path');
    expect(paths[0]?.getAttribute('fill')).toBe(semantic.dark['rank/advanced']);
    expect(paths[1]?.getAttribute('stroke')).toBe(semantic.dark['reward/fill']);
    expect(container.querySelectorAll('text')).toHaveLength(0);
  });

  it('fills as many pips as the sub-level and leaves the rest as rings', () => {
    for (const pips of [1, 3, 5] as const satisfies readonly RankPips[]) {
      const { container } = renderWithTheme(<RankInsignia rank={3} pips={pips} size="sm" />);
      const dots = circles(container);
      expect(dots, `pips ${pips}`).toHaveLength(RANK_PIPS_OF);
      const filled = dots.filter(
        (dot) => dot.getAttribute('fill') === semantic.light['rank/medium'],
      );
      const empty = dots.filter((dot) => dot.getAttribute('fill') === 'none');
      expect(filled, `pips ${pips}`).toHaveLength(pips);
      expect(empty, `pips ${pips}`).toHaveLength(RANK_PIPS_OF - pips);
      for (const dot of empty) {
        expect(dot.getAttribute('stroke')).toBe(semantic.light['rank/pip-empty']);
      }
    }
  });

  it('shows the name at sm and lg, and only the silhouette at xs', () => {
    const xs = renderWithTheme(<RankInsignia rank={1} pips={3} size="xs" />);
    expect(xs.container.textContent).toBe('');
    expect(circles(xs.container)).toHaveLength(0);
    expect(xs.container.querySelector('svg')?.getAttribute('width')).toBe(
      String(RANK_INSIGNIA_SIZES.xs),
    );
    expect(RANK_INSIGNIA_SIZES.xs).toBe(space[5]);

    const xsGold = renderWithTheme(<RankInsignia rank={4} pips={1} size="xs" />);
    expect(
      xsGold.container.querySelector('[data-testid="rank-gill"]')?.getAttribute('stroke-width'),
    ).toBe(String(space[1]));

    const sm = renderWithTheme(<RankInsignia rank={2} pips={3} size="sm" />);
    const smName = styledText(sm.container, bn['rank.kishor']);
    const smToken = typography['title-l'];
    expect(smName.textContent).toBe(bn['rank.kishor']);
    // `num-stat` has no Bangla line height. The sm name must use one that does.
    expect(smToken.lineHeightBn).not.toBeNull();
    expect(smName.style.fontSize).toBe(`${smToken.fontSize}px`);
    expect(smName.style.lineHeight).toBe(`${smToken.lineHeightBn}px`);
    expect(circles(sm.container)).toHaveLength(RANK_PIPS_OF);
    expect(RANK_INSIGNIA_SIZES.sm).toBe(space[7]);

    const lg = renderWithTheme(<RankInsignia rank={4} pips={3} size="lg" />);
    const lgName = styledText(lg.container, bn['rank.boro']);
    expect(lgName.style.fontSize).toBe(`${typography['title-l'].fontSize}px`);
    expect(lgName.style.lineHeight).toBe(`${typography['title-l'].lineHeightBn}px`);
    expect(lgName.style.color).toBe(rgb(semantic.light['text/primary']));
    expect(RANK_INSIGNIA_SIZES.lg).toBe(space[11]);
  });

  it('puts a token gap between the rank word and the pips', () => {
    const { getByTestId } = renderWithTheme(<RankInsignia rank={1} pips={3} size="sm" />);
    const row = getByTestId('rank-name-pips');
    expect(row.style.gap).toBe(`${space[3]}px`);
  });

  it('honours showName both ways', () => {
    const hidden = renderWithTheme(<RankInsignia rank={3} pips={1} size="lg" showName={false} />);
    expect(hidden.container.textContent).toBe('');
    expect(circles(hidden.container)).toHaveLength(RANK_PIPS_OF);

    const forced = renderWithTheme(<RankInsignia rank={1} pips={1} size="xs" showName />);
    const name = styledText(forced.container, bn['rank.jatka']);
    expect(name.style.fontSize).toBe(`${typography['label-s'].fontSize}px`);
    expect(name.style.lineHeight).toBe(`${typography['label-s'].lineHeightBn}px`);
    expect(circles(forced.container)).toHaveLength(0);
  });

  it('speaks the rank in the provider language, and Bangla digits only when numerals are on', () => {
    const bnRank = renderWithTheme(<RankInsignia rank={1} pips={3} size="sm" />);
    expect(bnRank.getByRole('img').getAttribute('aria-label')).toBe('জাটকা, লেভেল 3/5');

    const digits = renderWithTheme(
      <LocaleProvider locale="bn" banglaNumerals>
        <RankInsignia rank={1} pips={3} size="sm" />
      </LocaleProvider>,
    );
    expect(digits.getByRole('img').getAttribute('aria-label')).toBe('জাটকা, লেভেল ৩/৫');

    const bnTop = renderWithTheme(
      <LocaleProvider locale="bn" banglaNumerals>
        <RankInsignia rank={4} pips={5} size="lg" />
      </LocaleProvider>,
    );
    expect(bnTop.getByRole('img').getAttribute('aria-label')).toBe('বড় ইলিশ, লেভেল ৫/৫');

    const en = renderWithTheme(
      <LocaleProvider locale="en" banglaNumerals>
        <RankInsignia rank={1} pips={3} size="sm" />
      </LocaleProvider>,
    );
    expect(en.getByRole('img').getAttribute('aria-label')).toBe('Jatka, level 3 of 5');

    const replaced = renderWithTheme(
      <RankInsignia rank={2} pips={1} size="xs" accessibilityLabel="নিজের নাম" />,
    );
    expect(replaced.getByRole('img').getAttribute('aria-label')).toBe('নিজের নাম');
  });
});

function rgb(hex: string): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgb(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255})`;
}
