import { afterEach, describe, expect, it, vi } from 'vitest';
import { moment } from '@boro/tokens';
import { renderWithTheme } from '../../__tests__/helpers.js';
import { Text } from '../../primitives/Text.js';
import { CountUp, countAt, decelerate } from '../CountUp.js';
import { PopIn } from '../PopIn.js';

const format = (n: number): string => `${n} XP`;

describe('decelerate', () => {
  it('runs 0 → 1, clamps outside, and never goes backwards', () => {
    expect(decelerate(0)).toBe(0);
    expect(decelerate(1)).toBe(1);
    expect(decelerate(-1)).toBe(0);
    expect(decelerate(2)).toBe(1);
    expect(decelerate(Number.NaN)).toBe(0);
    // Most of the distance early: the soft landing is the point.
    expect(decelerate(0.3)).toBeGreaterThan(0.8);
    let previous = 0;
    for (let i = 0; i <= 1000; i++) {
      const next = decelerate(i / 1000);
      expect(next).toBeGreaterThanOrEqual(previous);
      previous = next;
    }
  });
});

describe('countAt', () => {
  it('starts at from, lands exactly on to, and shows whole numbers', () => {
    expect(countAt(0, 27, 0, moment.xpCountUpMs)).toBe(0);
    expect(countAt(0, 27, moment.xpCountUpMs, moment.xpCountUpMs)).toBe(27);
    expect(countAt(0, 27, moment.xpCountUpMs * 3, moment.xpCountUpMs)).toBe(27);
    expect(countAt(5, 9, 0, 0)).toBe(9);
    for (const to of [0, 1, 7, 27, 110, 5000]) {
      for (let t = 0; t <= moment.xpCountUpMs + 50; t += 10) {
        const n = countAt(0, to, t, moment.xpCountUpMs);
        expect(Number.isInteger(n)).toBe(true);
        expect(n).toBeGreaterThanOrEqual(0);
        expect(n).toBeLessThanOrEqual(to);
      }
    }
  });
});

describe('CountUp', () => {
  it('shows the final value at once with reduced motion, named by its label', () => {
    const { getByTestId } = renderWithTheme(
      <CountUp
        value={27}
        format={format}
        token="num-hero"
        accessibilityLabel="27 XP পেলে"
        testID="xp"
      />,
      { reduceMotion: true },
    );
    const node = getByTestId('xp');
    expect(node.textContent).toBe('27 XP');
    expect(node.getAttribute('aria-label')).toBe('27 XP পেলে');
  });

  it('shows the final value at once in lite and when settled', () => {
    const lite = renderWithTheme(
      <CountUp value={12} format={format} token="num-stat" accessibilityLabel="12" testID="a" />,
      { lite: true },
    );
    expect(lite.getByTestId('a').textContent).toBe('12 XP');
    const settled = renderWithTheme(
      <CountUp
        value={8}
        settled
        format={format}
        token="num-stat"
        accessibilityLabel="8"
        testID="b"
      />,
    );
    expect(settled.getByTestId('b').textContent).toBe('8 XP');
  });

  it('starts from `from` when it animates', () => {
    const { getByTestId } = renderWithTheme(
      <CountUp
        value={40}
        from={3}
        format={format}
        token="num-stat"
        accessibilityLabel="40"
        testID="c"
      />,
    );
    expect(getByTestId('c').textContent).toBe('3 XP');
  });
});

describe('CountUp after unmount', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('does nothing with a frame that still fires after it unmounted', () => {
    // A cancel that does not take: the queued frame fires anyway, as CI once saw.
    const queued: FrameRequestCallback[] = [];
    const raf = vi.fn((cb: FrameRequestCallback) => queued.push(cb));
    vi.stubGlobal('requestAnimationFrame', raf);
    vi.stubGlobal('cancelAnimationFrame', () => undefined);

    const view = renderWithTheme(
      <CountUp value={40} format={format} token="num-stat" accessibilityLabel="40" />,
    );
    expect(queued).toHaveLength(1);
    view.unmount();
    const calls = raf.mock.calls.length;
    queued[0]?.(16);
    // An unguarded tick would set state and queue the next frame.
    expect(raf.mock.calls.length).toBe(calls);
  });
});

describe('PopIn', () => {
  it('renders its children in both kinds', () => {
    const pop = renderWithTheme(
      <PopIn testID="p">
        <Text token="body-m">হ্যালো</Text>
      </PopIn>,
    );
    expect(pop.getByTestId('p').textContent).toBe('হ্যালো');
    const rise = renderWithTheme(
      <PopIn kind="rise" delayMs={80} testID="r">
        <Text token="body-m">hello</Text>
      </PopIn>,
      { reduceMotion: true },
    );
    expect(rise.getByTestId('r').textContent).toBe('hello');
  });
});
