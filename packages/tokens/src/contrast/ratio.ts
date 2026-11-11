/** WCAG 2.1 relative luminance and contrast ratio. */

export function parseHex(hex: string): readonly [number, number, number] {
  const h = hex.trim().replace('#', '');
  const full =
    h.length === 3
      ? h
          .split('')
          .map((c) => c + c)
          .join('')
      : h;
  if (!/^[0-9a-fA-F]{6}$/.test(full)) throw new Error(`Not a 6-digit hex colour: ${hex}`);
  return [
    parseInt(full.slice(0, 2), 16),
    parseInt(full.slice(2, 4), 16),
    parseInt(full.slice(4, 6), 16),
  ] as const;
}

/** WCAG 2.1 relative luminance. */
export function relativeLuminance(hex: string): number {
  const channels = parseHex(hex).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  const [r, g, b] = channels as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Contrast ratio, 1:1 to 21:1. Order of arguments does not matter. */
export function contrastRatio(a: string, b: string): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  const [hi, lo] = la >= lb ? [la, lb] : [lb, la];
  return (hi + 0.05) / (lo + 0.05);
}

export const WCAG = {
  /** Normal-size body text. */
  AA_NORMAL: 4.5,
  /** >= 18.66px bold or >= 24px regular. */
  AA_LARGE: 3,
  AAA_NORMAL: 7,
  /** UI component boundaries and graphical objects. */
  AA_NON_TEXT: 3,
  /** Our own floor for a hairline to be visible without being harsh. */
  HAIRLINE_MIN: 1.4,
} as const;
