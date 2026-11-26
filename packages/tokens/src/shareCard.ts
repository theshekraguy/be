/**
 * Forest share-card layout — `04 §9`, MVP on-device capture (`20` SO-9).
 * One size in v0.1 (FB/IG feed). Other sizes later — TODO(spec).
 *
 * The card is laid out at `logicalWidth` × `logicalHeight` (4:5) so type tokens
 * read at phone scale; `captureRef` still requests `width` × `height` so the PNG
 * is 1080×1350 on every device.
 */

export const SHARE_CARD = {
  /** FB/IG feed PNG output — primary (`04 §9`). */
  width: 1080,
  height: 1350,
  /**
   * Layout size (same 4:5 ratio as the PNG). Phone text tokens stay readable;
   * view-shot scales this up to `width` × `height`.
   */
  logicalWidth: 360,
  logicalHeight: 450,
  /**
   * Safe padding at logical size — 72 px at capture (360/1080 × 72).
   * Nothing important in the outer 10% (`04 §9`).
   */
  safePadding: 24,
  /**
   * The silhouette band takes the height the text leaves (it is the hero); this is
   * its floor at logical size, so a long headline squeezes it rather than clipping
   * the wordmark.
   */
  silhouetteMinHeight: 96,
  /** Preview width inside the sheet; scale = previewWidth / logicalWidth. */
  previewWidth: 280,
  /** Gap inside a stacked block (space scale step, not a raw px). */
  blockGap: 8,
} as const;

export type ShareCardToken = typeof SHARE_CARD;
