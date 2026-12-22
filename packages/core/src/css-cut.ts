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
 *
 * And their round edges (data-bevel), raised or cut in: roundLayer.
 */
import { lightOn } from "./css-texture.ts";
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

/**
 * A round edge (data-bevel) on a shape: the shape blurred over the edge's
 * width is a hill as high as it is opaque, and SVG can light a hill
 * (feDiffuseLighting). What it is brighter or darker by than level ground
 * goes over the shape as white or black. `to`: the light's azimuth and
 * elevation, degrees as SVG has them (0 right, 90 down); `hill` −1 for a bowl;
 * `bright`: less for a faint light, as in shadows.wgsl.
 */
export function roundLayer(
  bevel: number,
  to: readonly [number, number],
  hill: number,
  bright = 1,
): string {
  const level = Math.sin((to[1] * Math.PI) / 180);
  const over = (k: number, white: number, name: string) =>
    `<feColorMatrix in="lit" values="0 0 0 0 ${white} 0 0 0 0 ${white} 0 0 0 0 ${white} ${k} 0 0 0 ${round3(-k * level)}"/>` +
    `<feComposite in2="SourceAlpha" operator="in" result="${name}"/>`;
  return (
    `<feGaussianBlur in="SourceAlpha" stdDeviation="${round(bevel * 0.4)}"/>` +
    `<feDiffuseLighting surfaceScale="${round(bevel * 0.9 * hill)}" diffuseConstant="1" lighting-color="#fff" result="lit">` +
    `<feDistantLight azimuth="${Math.round(to[0])}" elevation="${Math.round(to[1])}"/></feDiffuseLighting>` +
    over(round3(0.6 * bright), 1, "up") +
    // (The dark side of a bowl is in its wall's shade already.)
    over(round3((hill < 0 ? -0.25 : -0.7) * bright), 0, "down")
  );
}
const round3 = (v: number) => Math.round(v * 1000) / 1000;

/** The filter that draws them, and a round edge if there is one (roundLayer). */
export function cutFilter(id: string, layers: readonly CutLayer[], edge = ""): string {
  const shades = layers.map(
    (l, i) =>
      `<feFlood flood-color="rgb(${l.rgb})" flood-opacity="${l.alpha}"/>` +
      `<feComposite in2="SourceAlpha" operator="out"/>` +
      `<feOffset dx="${l.dx}" dy="${l.dy}"/>` +
      `<feGaussianBlur stdDeviation="${l.sigma}"/>` +
      `<feComposite in2="SourceAlpha" operator="in" result="s${i}"/>`,
  );
  const merged = [...layers.map((_, i) => `s${i}`), ...(edge ? ["up", "down"] : [])]
    .map((name) => `<feMergeNode in="${name}"/>`)
    .join("");
  return (
    `<filter id="${id}" x="-20%" y="-30%" width="140%" height="160%" color-interpolation-filters="sRGB">` +
    `${shades.join("")}${edge}<feMerge><feMergeNode in="SourceGraphic"/>${merged}</feMerge></filter>`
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
      const filters = new Map<string, string>(); // a filter → its id
      const rules = new Map<string, string>(); // an id → what goes with it
      const now = new Set<Element>();
      const marks: [Element, string][] = [];
      for (const el of root.querySelectorAll<HTMLElement | SVGElement>(CUT_SHAPES)) {
        const css = getComputedStyle(el);
        const number = (raw = "") => Number.parseFloat(inStyle(raw, css)) || 0;
        const depth = number(el.dataset.depth);
        const bevel = Math.min(number(el.dataset.bevel), 63);
        if (!(depth < 0 || (depth > 0 && bevel > 0))) continue;
        const r = el.getBoundingClientRect();
        const at = {
          cx: r.left + r.width / 2 + window.scrollX,
          cy: r.top + r.height / 2 + window.scrollY,
        };
        const layers = cutLayers(Math.abs(depth), lights, at);
        const to = bevel > 0 ? lightOn(lights, at) : null;
        const edge = to
          ? roundLayer(
              bevel,
              [
                (Math.atan2(to[1] ?? 0, to[0] ?? 0) * 180) / Math.PI,
                (Math.asin(to[2] ?? 1) * 180) / Math.PI,
              ],
              Math.sign(depth),
              Math.min(1.25 * (to[3] ?? 1), 1),
            )
          : "";
        if (!layers.length && !edge) continue;
        // A raised shape has its shadow from here too: a text-shadow would be
        // a part of what the filter takes for the shape. Only the first
        // light's: filters chain, so a second would be a shadow of the first.
        const [sun] = depth > 0 ? layers : [];
        const shadow = sun
          ? ` drop-shadow(${sun.dx}px ${sun.dy}px ${sun.sigma}px rgb(${sun.rgb} / ${sun.alpha}))`
          : "";
        const filter = cutFilter("@", depth < 0 ? layers : [], edge);
        const key = filter + shadow;
        const id = filters.get(key) ?? `penumbra-cut-${filters.size}`;
        filters.set(key, id);
        rules.set(id, shadow);
        marks.push([el, id]);
        now.add(el);
      }
      for (const el of marked) if (!now.has(el)) el.removeAttribute(MARK);
      for (const [el, id] of marks) if (el.getAttribute(MARK) !== id) el.setAttribute(MARK, id);
      marked = now;
      const all = [...filters]
        .map(([key, id]) => key.slice(0, key.indexOf("</filter>") + 9).replace('"@"', `"${id}"`))
        .join("");
      const css = [...rules]
        .map(
          ([id, shadow]) =>
            `[${MARK}="${id}"] { filter: url(#${id})${shadow} !important; text-shadow: none !important; }`,
        )
        .join(" ");
      if (all + css === drawn) return;
      drawn = all + css;
      svg.innerHTML = all;
      style.textContent = `@layer penumbra { @media screen and (forced-colors: none) { ${css} } }`;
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
