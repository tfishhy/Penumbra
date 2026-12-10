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
import { type Light, shadowStep } from "./light.ts";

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
  const cx = view.x + view.width / 2;
  const cy = view.y + view.height / 2;
  let d: [number, number];
  switch (key.type) {
    case "directional": {
      const [x, y] = shadowStep({ ...key, elevation: 45 }); // direction only
      d = [x, y];
      break;
    }
    case "overhead":
      d = [0, 1];
      break;
    case "edge":
      d = { left: [1, 0], right: [-1, 0], top: [0, 1], bottom: [0, -1] }[key.side] as [
        number,
        number,
      ];
      break;
    case "cursor":
      d = pointer ? [view.width / 2 - pointer.x, view.height / 2 - pointer.y] : [0, 1];
      break;
    case "tube":
      d = [cx - (key.x1 + key.x2) / 2, cy - (key.y1 + key.y2) / 2];
      break;
    default:
      d = [cx - key.x, cy - key.y];
  }
  const len = Math.hypot(d[0], d[1]);
  if (len < 1e-6) return [0, 1]; // light straight over the middle: shade below
  const step = (EMBOSS_STEP * Math.PI) / 180;
  const a = Math.round(Math.atan2(d[1], d[0]) / step) * step;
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

const STYLE_ID = "penumbra-emboss";
const CSS =
  "[data-depth-text]{text-shadow:var(--penumbra-emboss,none)}" +
  '[data-depth-text="engraved"]{text-shadow:var(--penumbra-engrave,none)}';

/**
 * Keeps the root's emboss properties in step with the lights. `update` is
 * cheap when nothing changed (it compares the strings it last wrote), and
 * does nothing on a page without `[data-depth-text]`, checked again when
 * `rescan` is called (on light and theme changes, not every pointer move).
 */
export function createEmboss(doc: Document = document) {
  let present = false;
  let written = "";
  const rescan = () => {
    present = doc.querySelector("[data-depth-text]") !== null;
    if (present && !doc.getElementById(STYLE_ID)) {
      const style = doc.createElement("style");
      style.id = STYLE_ID;
      style.textContent = CSS;
      doc.head.append(style);
    }
  };
  return {
    rescan,
    update(lights: readonly Light[], pointer: { x: number; y: number } | null, dark: boolean) {
      if (!present) return;
      const win = doc.defaultView;
      const view = {
        x: win?.scrollX ?? 0,
        y: win?.scrollY ?? 0,
        width: win?.innerWidth ?? 0,
        height: win?.innerHeight ?? 0,
      };
      const dir = keyShadowDirection(lights, pointer, view);
      const [emboss, engrave] = dir ? embossShadows(dir, dark) : ["none", "none"];
      const next = `${emboss}|${engrave}`;
      if (next === written) return;
      written = next;
      const root = doc.documentElement.style;
      root.setProperty("--penumbra-emboss", emboss);
      root.setProperty("--penumbra-engrave", engrave);
    },
    destroy() {
      doc.getElementById(STYLE_ID)?.remove();
      doc.documentElement.style.removeProperty("--penumbra-emboss");
      doc.documentElement.style.removeProperty("--penumbra-engrave");
    },
  };
}
