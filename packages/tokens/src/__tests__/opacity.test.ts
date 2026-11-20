import { describe, expect, it } from 'vitest';
import { opacity } from '../opacity.js';

describe('opacity', () => {
  it('dims a disabled control halfway, inside (0, 1)', () => {
    expect(opacity.disabled).toBe(0.5);
    expect(opacity.disabled).toBeGreaterThan(0);
    expect(opacity.disabled).toBeLessThan(1);
  });

  it('dims a sheet scrim inside (0, 1)', () => {
    expect(opacity.scrim).toBeGreaterThan(0);
    expect(opacity.scrim).toBeLessThan(1);
  });
});
