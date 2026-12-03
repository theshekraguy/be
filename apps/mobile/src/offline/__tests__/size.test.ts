import { describe, expect, it } from 'vitest';
import { packSizeLabel } from '../size';

describe('packSizeLabel', () => {
  it('shows whole kilobytes under a megabyte, never zero, rounded up', () => {
    expect(packSizeLabel(1)).toEqual({ key: 'offline.sizeKb', n: 1 });
    expect(packSizeLabel(1024)).toEqual({ key: 'offline.sizeKb', n: 1 });
    expect(packSizeLabel(1025)).toEqual({ key: 'offline.sizeKb', n: 2 });
    expect(packSizeLabel(1024 * 1024 - 1)).toEqual({ key: 'offline.sizeKb', n: 1024 });
  });

  it('shows megabytes to one decimal from 1 MB, rounded up', () => {
    expect(packSizeLabel(1024 * 1024)).toEqual({ key: 'offline.sizeMb', n: 1 });
    expect(packSizeLabel(1024 * 1024 + 1)).toEqual({ key: 'offline.sizeMb', n: 1.1 });
    expect(packSizeLabel(5.04 * 1024 * 1024)).toEqual({ key: 'offline.sizeMb', n: 5.1 });
  });
});
