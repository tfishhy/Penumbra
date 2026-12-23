/**
 * Embossed and engraved text (roadmap 4.5, opt-in with `data-depth-text`).
 *
 * Text on a raised surface catches light on the edges of its glyphs that face
 * the light and is shaded on the others, a pixel wide. A CSS text-shadow
 * draws exactly that, crisply at any DPR, following the text's own layout,
 * and without touching layout, hit-testing or the accessibility tree. What
 * the engine adds is the direction: the shadow falls away from the scene's
 * key light, so it turns as the sun, a lamp or the cursor moves.
 *
 * The scene writes two custom properties on the root, which a small
 * stylesheet applies to `[data-depth-text]` (embossed: raised letters) and
 * `[data-depth-text="engraved"]` (cut in: highlight and shade swap sides).
 * The direction is rounded to EMBOSS_STEP degrees, so a moving cursor
 * restyles the page only when the direction visibly changes.
 */
import {
  type DirectionalLight,
  type EdgeLight,
  type Light,
  type PointLight,
  shadowStep,
} from "./light.ts";

/** Direction rounding, degrees. */
export const EMBOSS_STEP = 15;

/** Unit vector (screen, y down) along which shadows fall from the key light, or null. */
export function keyShadowDirection(
  lights: readonly Light[],
  pointer: { x: number; y: number } | null,
  view: { x: number; y: number; width: number; height: number },
): [number, number] | null {
  // The key light: the strongest light with a direction.
  let key: Light | null = null;
  for (const l of lights) {
    if (l.type === "ambient" || (l.type === "cursor" && !pointer)) continue;
    if (!key || l.strength > key.strength) key = l;
  }
  if (!key) return null;
  // The way the light goes, for one that comes from a side (as a sun's angle).
  const angle = {
    directional: (key as DirectionalLight).angle,
    beam: (key as DirectionalLight).angle,
    overhead: 180,
    edge: { left: 90, right: 270, top: 180, bottom: 0 }[(key as EdgeLight).side],
  }[key.type as "edge"];
  let d: readonly number[];
  if (angle !== undefined) d = shadowStep({ angle, elevation: 45 } as DirectionalLight);
  else {
    // Else away from where it hangs, as seen from the middle of the page.
    const { x, y } =
      key.type === "tube"
        ? { x: (key.x1 + key.x2) / 2, y: (key.y1 + key.y2) / 2 }
        : (key as PointLight);
    d =
      pointer && key.type === "cursor"
        ? [view.width / 2 - pointer.x, view.height / 2 - pointer.y]
        : [view.x + view.width / 2 - x, view.y + view.height / 2 - y];
  }
  const len = Math.hypot(...d);
  if (len < 1e-6) return [0, 1]; // light straight over the middle: shade below
  const step = (EMBOSS_STEP * Math.PI) / 180;
  const a = Math.round(Math.atan2(d[1] as number, d[0] as number) / step) * step;
  return [Math.cos(a), Math.sin(a)];
}

const px = (v: number) => `${Math.round(v * 100) / 100}px`;

/**
 * The two text-shadows for a shadow direction: embossed (highlight toward
 * the light, shade away) and engraved (the reverse). Dark pages get a
 * fainter highlight and a deeper shade, as their shadows do.
 */
export function embossShadows(dir: [number, number], dark: boolean): [string, string] {
  const [x, y] = dir;
  const light = dark ? "rgba(255,255,255,0.14)" : "rgba(255,255,255,0.6)";
  const shade = dark ? "rgba(0,0,0,0.55)" : "rgba(0,0,0,0.22)";
  const toward = `${px(-x)} ${px(-y)} 0`;
  const away = `${px(x)} ${px(y)} 0`;
  return [`${toward} ${light}, ${away} ${shade}`, `${away} ${light}, ${toward} ${shade}`];
}
