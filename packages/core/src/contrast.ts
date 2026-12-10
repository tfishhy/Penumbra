/**
 * How much glow a surface can take before its own text gets hard to read
 * (roadmap 9.1).
 *
 * The overlay lightens text as much as the surface under it: a lighten of
 * L (a screen, per sRGB channel) turns a colour c into L + c(1 − L). Both
 * the ink and the surface move toward white, so their contrast drops. Each
 * lit element's text colour and surface colour are known to the DOM sync,
 * so it can work out the largest L that keeps the WCAG contrast at a
 * target, and the shader caps the glow on that element's top to it.
 *
 * The target is AA's 4.5:1 for body text. Text that starts below that is
 * already hard to read; it may lose at most a tenth of what it has.
 */

/** WCAG relative luminance of an sRGB colour (channels 0..1). */
export function luminance([r, g, b]: readonly [number, number, number]): number {
  const f = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

/** WCAG contrast ratio of two colours, ≥ 1. */
export function contrastRatio(
  a: readonly [number, number, number],
  b: readonly [number, number, number],
): number {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** Body-text contrast the glow must leave (WCAG AA). */
export const TEXT_CONTRAST = 4.5;

const screen = (c: readonly [number, number, number], l: number) =>
  c.map((v) => l + v * (1 - l)) as [number, number, number];

/**
 * The most lightening L (0..1) a surface of colour `surface` can take while
 * its `ink` keeps TEXT_CONTRAST (or 90 % of its contrast, if it starts
 * lower). 1 means no limit. Contrast falls steadily as L grows, so a
 * bisection finds it.
 */
export function glowCap(
  surface: readonly [number, number, number],
  ink: readonly [number, number, number],
): number {
  const start = contrastRatio(surface, ink);
  const target = Math.min(TEXT_CONTRAST, start * 0.9);
  if (contrastRatio(screen(surface, 1), screen(ink, 1)) >= target) return 1;
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 20; i++) {
    const mid = (lo + hi) / 2;
    if (contrastRatio(screen(surface, mid), screen(ink, mid)) >= target) lo = mid;
    else hi = mid;
  }
  return lo;
}
