// The corners of a box, as CSS has them (`border-radius`).

/** A computed corner radius in px (an elliptical one's first), on a box `size` across. */
export const radiusIn = (css: string | undefined, size: number): number =>
  (Number.parseFloat(css ?? "") || 0) * (css?.includes("%") ? size / 100 : 1);

/**
 * The four corners' `border-radius`, from the shorthand: one style read, which
 * costs about as much as measuring a box. As CSS has it, what isn't said is as
 * the corner across from it, or the first. (What is after a slash makes them
 * elliptical: mask-outline.ts.)
 */
export const cornersOf = (style: CSSStyleDeclaration): string[] => {
  const [a = "", b = a, c = a, d = b] = style.borderRadius.replace(/ \/.*/, "").split(" ");
  return [a, b, c, d];
};

/**
 * The corners of a box of this size (Backgrounds 5.5): where two along a side
 * are longer than it, all are made smaller alike. So one corner alone may take up
 * a whole side (a half circle), and not half of it at most.
 */
export function fitRadii(radii: readonly number[], w: number, h: number): number[] {
  const [tl = 0, tr = 0, br = 0, bl = 0] = radii;
  const across = Math.max(tl + tr, bl + br) / (w || 0.1);
  const down = Math.max(tl + bl, tr + br) / (h || 0.1);
  return radii.map((r) => r / Math.max(across, down, 1));
}
