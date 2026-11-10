/**
 * Perceptual distance, for verifying the claim `04 §3.6` actually makes about the
 * data-visualisation palette: "perceptually distinct in both themes, and
 * distinguishable in deuteranopia."
 *
 * Luminance contrast is the wrong tool for that — two colours of different hue and
 * similar lightness read as clearly different but score ~1.05:1. So this module
 * measures CIE Lab ΔE*ab, and measures it again through a deuteranopia simulation.
 */
import { parseHex } from './ratio.js';

type Rgb = readonly [number, number, number];
type Lab = readonly [number, number, number];

/** sRGB (0–255) → linear-light (0–1). */
function toLinear(c: number): number {
  const s = c / 255;
  return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

function fromLinear(c: number): number {
  const v = c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
  return Math.min(255, Math.max(0, Math.round(v * 255)));
}

/** Linear sRGB → CIE XYZ, D65. */
function linearRgbToXyz(r: number, g: number, b: number): Rgb {
  return [
    r * 0.4124564 + g * 0.3575761 + b * 0.1804375,
    r * 0.2126729 + g * 0.7151522 + b * 0.072175,
    r * 0.0193339 + g * 0.119192 + b * 0.9503041,
  ] as const;
}

const D65 = { x: 0.95047, y: 1.0, z: 1.08883 } as const;

export function hexToLab(hex: string): Lab {
  const [r8, g8, b8] = parseHex(hex);
  const [x, y, z] = linearRgbToXyz(toLinear(r8), toLinear(g8), toLinear(b8));
  const f = (t: number): number => (t > 216 / 24389 ? Math.cbrt(t) : (841 / 108) * t + 4 / 29);
  const fx = f(x / D65.x);
  const fy = f(y / D65.y);
  const fz = f(z / D65.z);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)] as const;
}

/** CIE ΔE*ab (1976). Roughly: < 2.3 is indistinguishable, > 10 is obviously different. */
export function deltaE76(a: string, b: string): number {
  const [l1, a1, b1] = hexToLab(a);
  const [l2, a2, b2] = hexToLab(b);
  return Math.hypot(l1 - l2, a1 - a2, b1 - b2);
}

/**
 * Deuteranopia simulation (Viénot, Brettel & Mollon 1999 — the LMS projection form).
 * Applied in linear light, which is where the transform is defined.
 */
export function simulateDeuteranopia(hex: string): string {
  const [r8, g8, b8] = parseHex(hex);
  const r = toLinear(r8);
  const g = toLinear(g8);
  const b = toLinear(b8);

  // sRGB linear → LMS (Hunt-Pointer-Estevez, normalised to D65)
  const l = 0.31399022 * r + 0.63951294 * g + 0.04649755 * b;
  const m = 0.15537241 * r + 0.75789446 * g + 0.08670142 * b;
  const s = 0.01775239 * r + 0.10944209 * g + 0.87256922 * b;

  // Deuteranope: the M cone is missing, so M is reconstructed from L and S.
  const mSim = 0.9513092 * l + 0.0 * m + 0.04866992 * s;

  // LMS → sRGB linear
  const rOut = 5.47221206 * l - 4.6419601 * mSim + 0.16963708 * s;
  const gOut = -1.1252419 * l + 2.29317094 * mSim - 0.1678952 * s;
  const bOut = 0.02980165 * l - 0.19318073 * mSim + 1.16364789 * s;

  return `#${[rOut, gOut, bOut].map((c) => fromLinear(c).toString(16).padStart(2, '0')).join('')}`;
}

/** ΔE between two colours as a deuteranope sees them. */
export function deltaE76Deuteranopia(a: string, b: string): number {
  return deltaE76(simulateDeuteranopia(a), simulateDeuteranopia(b));
}

/**
 * Thresholds for a categorical series. A ΔE of 10 is comfortably past the ~2.3
 * just-noticeable-difference, with headroom for small swatches and cheap screens.
 */
export const DELTA_E = { categoricalMin: 10, deuteranopiaMin: 10 } as const;
