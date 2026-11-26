import { describe, expect, it } from 'vitest';
import { SHARE_CARD } from '../shareCard.js';

describe('SHARE_CARD', () => {
  it('keeps a 4:5 logical layout that scales to the feed PNG size', () => {
    expect(SHARE_CARD.width).toBe(1080);
    expect(SHARE_CARD.height).toBe(1350);
    expect(SHARE_CARD.logicalWidth * SHARE_CARD.height).toBe(
      SHARE_CARD.logicalHeight * SHARE_CARD.width,
    );
    expect(SHARE_CARD.previewWidth).toBeLessThan(SHARE_CARD.logicalWidth);
    expect(SHARE_CARD.silhouetteMinHeight).toBeLessThan(SHARE_CARD.logicalHeight / 2);
  });

  it('maps logical safe padding to the §9 72 px at capture scale', () => {
    const scale = SHARE_CARD.width / SHARE_CARD.logicalWidth;
    expect(SHARE_CARD.safePadding * scale).toBe(72);
  });
});
