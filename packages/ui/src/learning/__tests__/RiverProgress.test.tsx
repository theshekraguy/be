import { describe, expect, it } from 'vitest';
import { screen } from '@testing-library/react';
import { renderWithTheme } from '../../__tests__/helpers.js';
import { RIVER_RUN_THRESHOLD, RiverProgress } from '../RiverProgress.js';

describe('RiverProgress — স্রোত (04 §6.9)', () => {
  it('is a progressbar whose value is the percentage, clamped', () => {
    renderWithTheme(<RiverProgress progress={0.4} testID="bar" />);
    expect(screen.getByTestId('bar').getAttribute('aria-valuenow')).toBe('40');
  });

  it('clamps nonsense progress into 0–100', () => {
    renderWithTheme(<RiverProgress progress={7} testID="hi" />);
    expect(screen.getByTestId('hi').getAttribute('aria-valuenow')).toBe('100');
    renderWithTheme(<RiverProgress progress={Number.NaN} testID="nan" />);
    expect(screen.getByTestId('nan').getAttribute('aria-valuenow')).toBe('0');
  });

  it('shows the run label only from the threshold on', () => {
    renderWithTheme(<RiverProgress progress={0.5} run={RIVER_RUN_THRESHOLD - 1} testID="below" />);
    expect(screen.queryByTestId('below-run')).toBeNull();
    renderWithTheme(<RiverProgress progress={0.5} run={RIVER_RUN_THRESHOLD} testID="at" />);
    expect(screen.getByTestId('at-run')).toBeTruthy();
  });

  it('still shows the run in reduced motion — the state is information, not decoration', () => {
    renderWithTheme(<RiverProgress progress={0.5} run={RIVER_RUN_THRESHOLD} testID="rm" />, {
      reduceMotion: true,
    });
    expect(screen.getByTestId('rm-run')).toBeTruthy();
  });
});
