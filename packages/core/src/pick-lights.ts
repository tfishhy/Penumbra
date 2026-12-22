// Which lights are drawn when a page has more than fit (MAX_LIGHTS): those
// whose light can reach the screen. Loaded with the first page that has too
// many. A page can have a lit sign in every section: only a few are ever in
// view together.
import { type Light, MAX_LIGHTS } from "./light.ts";

export interface PickView {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** See `away`. */
const FAINT = 3;
/** A light is there a little before it is needed, so that a scroll never sees one come on. */
const EARLY = 200;

/**
 * How far a light's reach ends from the screen, px: 0 if it gets there (or
 * has no place of its own, or is fixed to the screen).
 */
function away(l: Light, view: PickView): number {
  if (!(l.strength > 0 || l.intensity > 0)) return Number.POSITIVE_INFINITY; // out
  let box: [x0: number, y0: number, x1: number, y1: number];
  if (l.type === "tube")
    box = [Math.min(l.x1, l.x2), Math.min(l.y1, l.y2), Math.max(l.x1, l.x2), Math.max(l.y1, l.y2)];
  else if (l.type === "area") {
    const r = Math.hypot(l.width, l.depth) / 2;
    box = [l.x - r, l.y - r, l.x + r, l.y + r];
  } else if (l.type === "point" || l.type === "spot" || l.type === "beam")
    box = [l.x, l.y, l.x, l.y];
  else return 0;
  const dx = Math.max(box[0] - (view.x + view.width), view.x - box[2], 0);
  const dy = Math.max(box[1] - (view.y + view.height), view.y - box[3], 0);
  // Without a radius it has no end, but at three times its height its pool,
  // (1 + d²/h²)^(-3/2), is down to 3 %: too little to see one come on.
  const reach = l.radius > 0 ? Math.max(l.radius, l.glareSize ?? 0) : FAINT * l.height;
  return Math.max(Math.hypot(dx, dy) - reach - EARLY, 0);
}

/**
 * The lights to draw, in the order they were given, and how many are left
 * out that would have been seen. Among those that reach the screen the first
 * given win, as before.
 */
export function pickLights(
  lights: readonly Light[],
  view: PickView,
  fixed: (light: Light) => boolean = () => false,
): { lights: Light[]; missed: number } {
  const far = lights.map((l) => (fixed(l) ? 0 : away(l, view)));
  const order = lights
    .map((_, i) => i)
    .sort((a, b) => (far[a] === far[b] ? a - b : (far[a] as number) - (far[b] as number)));
  const taken = new Set(order.slice(0, MAX_LIGHTS));
  return {
    lights: lights.filter((_, i) => taken.has(i)),
    missed: order.slice(MAX_LIGHTS).filter((i) => far[i] === 0).length,
  };
}

/** pickLights for one scene: it says so once if lights are left out that would have been seen. */
export function createPicker() {
  let warned = false;
  return (...args: Parameters<typeof pickLights>): Light[] => {
    const { lights, missed } = pickLights(...args);
    if (missed > 0 && !warned) {
      warned = true;
      console.warn(
        `[penumbra] ${missed} light(s) dropped: at most ${MAX_LIGHTS} at once on screen`,
      );
    }
    return lights;
  };
}
