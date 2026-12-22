/**
 * Letters and icons cut into the page (a data-depth below 0 with
 * data-depth-shape) without WebGPU: loaded by the CSS fallback with a page's
 * first. A box has an inset box-shadow; glyphs have no such thing, but an SVG
 * filter can make one of any shape:
 *
 *   everything that isn't the glyph, filled with shade  (flood, out)
 *   moved and blurred as the light throws it            (offset, blur)
 *   and kept where the glyph is                         (in)
 *
 * What is left bright is the shape's own shadow, moved: the light its opening
 * lets in (well.wgsl). One such layer for each light, as in cssShadow.
 */
import { type Light, shadowStep, skyShift } from "./light.ts";
import { inStyle, parseColor } from "./material.ts";

/** Elements that may be cut in; which are is up to their depth. */
export const CUT_SHAPES =
  '[data-depth][data-depth-shape="text"], [data-depth][data-depth-shape="alpha"]';
const MARK = "data-penumbra-cut";
const round = (v: number) => Math.round(v * 10) / 10 + 0; // (never −0)

export interface CutLayer {
  dx: number;
  dy: number;
  sigma: number;
  alpha: number;
  rgb: string;
}

/** The shade each light leaves in a shape `deep` px deep whose middle is at `at`, document px. */
export function cutLayers(
  deep: number,
  lights: readonly Light[],
  at: { cx: number; cy: number },
): CutLayer[] {
  const out: CutLayer[] = [];
  for (const l of lights) {
    let [dx, dy, sigma, alpha] = [0, 0, 0, l.strength];
    if (l.type === "directional") {
      [dx, dy] = shadowStep(l);
      sigma = l.softness;
    } else if (l.type === "ambient") {
      dy = skyShift(l);
      sigma = l.spread;
    } else if ("x" in l) {
      // A lamp: away from it, by similar triangles.
      const [x, y] = [at.cx - l.x, at.cy - l.y];
      [dx, dy, sigma] = [x / l.height, y / l.height, l.size / l.height];
      const share = "radius" in l && l.radius > 0 ? 1 - (x * x + y * y) / l.radius ** 2 : 1;
      alpha *= Math.max(share, 0) ** 2;
    } else continue; // the cursor, the screen's edges
    if (alpha < 0.01) continue;
    const [r, g, b] = parseColor(l.shadowColor) ?? [0, 0, 0];
    out.push({
      dx: round(dx * deep),
      dy: round(dy * deep),
      sigma: round(Math.max(sigma * deep, 0.4)),
      alpha: Math.round(alpha * 100) / 100,
      rgb: [r, g, b].map((v) => Math.round(v * 255)).join(" "),
    });
  }
  return out;
}

/** The filter that draws them. */
export function cutFilter(id: string, layers: readonly CutLayer[]): string {
  const shades = layers.map(
    (l, i) =>
      `<feFlood flood-color="rgb(${l.rgb})" flood-opacity="${l.alpha}"/>` +
      `<feComposite in2="SourceAlpha" operator="out"/>` +
      `<feOffset dx="${l.dx}" dy="${l.dy}"/>` +
      `<feGaussianBlur stdDeviation="${l.sigma}"/>` +
      `<feComposite in2="SourceAlpha" operator="in" result="s${i}"/>`,
  );
  const merged = layers.map((_, i) => `<feMergeNode in="s${i}"/>`).join("");
  return (
    `<filter id="${id}" x="-20%" y="-30%" width="140%" height="160%" color-interpolation-filters="sRGB">` +
    `${shades.join("")}<feMerge><feMergeNode in="SourceGraphic"/>${merged}</feMerge></filter>`
  );
}

export function createCssCut(root: Element) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("width", "0");
  svg.setAttribute("height", "0");
  svg.style.position = "absolute";
  const style = document.createElement("style");
  let marked = new Set<Element>();
  let drawn = "";
  return {
    paint(lights: readonly Light[]) {
      const filters = new Map<string, string>(); // its layers → its id
      const now = new Set<Element>();
      const marks: [Element, string][] = [];
      for (const el of root.querySelectorAll<HTMLElement | SVGElement>(CUT_SHAPES)) {
        const css = getComputedStyle(el);
        const deep = -Number.parseFloat(inStyle(el.dataset.depth ?? "", css));
        if (!(deep > 0)) continue;
        const r = el.getBoundingClientRect();
        const layers = cutLayers(deep, lights, {
          cx: r.left + r.width / 2 + window.scrollX,
          cy: r.top + r.height / 2 + window.scrollY,
        });
        if (!layers.length) continue;
        const key = JSON.stringify(layers);
        const id = filters.get(key) ?? `penumbra-cut-${filters.size}`;
        filters.set(key, id);
        marks.push([el, id]);
        now.add(el);
      }
      for (const el of marked) if (!now.has(el)) el.removeAttribute(MARK);
      for (const [el, id] of marks) if (el.getAttribute(MARK) !== id) el.setAttribute(MARK, id);
      marked = now;
      const all = [...filters].map(([key, id]) => cutFilter(id, JSON.parse(key))).join("");
      if (all === drawn) return;
      drawn = all;
      svg.innerHTML = all;
      style.textContent = `@layer penumbra { @media screen and (forced-colors: none) { ${[...filters.values()].map((id) => `[${MARK}="${id}"] { filter: url(#${id}) !important; }`).join(" ")} } }`;
      if (!svg.isConnected) document.documentElement.append(svg);
      if (!style.isConnected) document.head.append(style);
    },
    destroy() {
      for (const el of marked) el.removeAttribute(MARK);
      svg.remove();
      style.remove();
    },
  };
}
