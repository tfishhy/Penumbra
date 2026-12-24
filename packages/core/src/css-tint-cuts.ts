// The shadows of coloured lights, cut out of the colour they lay over the page, without
// WebGPU. Loaded with css-covers.ts, with the first such light.

import type { INNER, LampBox, LampView, ViewRect } from "./css-renderer.ts";
import { falloff, type Light, shadowStep, spotReach } from "./light.ts";
import { parseColor } from "./material.ts";
import { pointShadow } from "./shadow.ts";

/** What this needs of css-renderer.ts, handed over: importing it back would cut that chunk in two. */
type Tools = typeof INNER;

const a3 = (v: number) => Math.round(v * 1000) / 1000;

/**
 * How strongly each of the coloured `lights` tints the point (x, y) (document
 * px), as tintLayer draws it: its intensity × its pool there × its saturation.
 */
function tintsAt(
  { tints, landing }: Tools,
  lights: readonly Light[],
  x: number,
  y: number,
  pointer: readonly [number, number] | null,
  view: LampView,
  adds: boolean,
): number[] {
  return lights.map((l) => {
    if (!(adds || tints(l))) return 0;
    const c = parseColor(l.color) ?? [1, 1, 1];
    const full = l.intensity * (adds ? 1 : 1 - Math.min(...c) / Math.max(...c, 1e-4));
    return full * landing(l, x, y, pointer, view);
  });
}

/** A shadow lighter than this keeps the tint (cutting it would show a step). */
const TINT_CUT_ALPHA = 0.2;

/**
 * Where the tint veil must leave the page neutral (roadmap 22.2, 23.2): the
 * shadows that coloured lights cast. On the GPU the hue veil goes with the
 * light, so where an element blocks a warm lamp its shadow is the page's
 * own colour darkened, not warmed. The fallback's veil is one element over
 * the page, so it cuts holes in its mask instead:
 *  - `cuts`: each raised element's shadow box under each coloured light,
 *    with its blur and rounded corners, where that shadow is at least
 *    TINT_CUT_ALPHA dark. The box is the one its box-shadow draws:
 *      point, spot, cursor (lampShadow): the cast's centre, the caster
 *        grown by the spread;
 *      tube, panel, bar (stretchedShadow): the union of its translated
 *        layers, each grown by the spread;
 *      a sun (cssShadow): the caster moved by shadowStep × its height.
 *  - `keeps`: the casting elements' own boxes, added back, since a shadow's
 *    box lies partly under its caster, whose face the light lights (and
 *    tints).
 * Approximate: a cut removes every light's tint there rather than only the
 * blocked light's, and a stretched shadow's box is its bounding box (a
 * tube's diagonal shadow cuts a little more than it covers). Only elements
 * resting on the page: a nested element's shadow lies on its parent's kept
 * face. `pointer` is the cursor in document px; boxes are in document px;
 * those of an element that is a light leave out what `skip` says;
 * the result is in px from `origin` (document px), the viewport's corner by
 * default, or the layer's.
 */
export function tintCuts(
  tools: Tools,
  boxes: readonly LampBox[],
  lights: readonly Light[],
  pointer: readonly [number, number] | null,
  view: LampView,
  origin: { x: number; y: number } = { x: view.scrollX, y: view.scrollY },
  skip?: (l: Light, box: LampBox) => boolean,
  /** By night on a dark page a light is added there, white or not: its shadows too. */
  adds = false,
): { cuts: ViewRect[]; keeps: ViewRect[] } {
  const beams = tools.beams();
  const cuts: ViewRect[] = [];
  const keeps = new Set<LampBox>();
  // A cut: the caster's box moved by (dx, dy), `wider` and `taller` in all,
  // and grown by `spread` on every side (CSS grows the corners with it),
  // softened by σ.
  const cut = (
    of: number,
    box: LampBox,
    dx: number,
    dy: number,
    spread: number,
    sigma: number,
    wider = 0,
    taller = 0,
  ) => {
    // What the others light there keeps its colour: only this one's share of
    // it is gone. (Taken where the shadow shows, past the edge of its box.)
    const at = Math.hypot(dx, dy) || 1;
    const all = tintsAt(
      tools,
      lights,
      box.cx + dx + (dx / at) * 0.5 * box.halfW,
      box.cy + dy + (dy / at) * 0.5 * box.halfH,
      pointer,
      view,
      adds,
    );
    const sum = all.reduce((a, b) => a + b, 0);
    const share = sum > 0 ? Math.min((all[of] ?? 0) / sum, 1) : 1;
    if (share < 0.05) return;
    const hw = box.halfW + wider / 2 + spread;
    const hh = box.halfH + taller / 2 + spread;
    cuts.push({
      x: box.cx + dx - hw - origin.x,
      y: box.cy + dy - hh - origin.y,
      w: 2 * hw,
      h: 2 * hh,
      blur: sigma,
      radius: (box.radius ?? 0) + spread,
      ...(box.radii && { radii: box.radii.map((r) => (r ? r + spread : 0)) }),
      ...(share < 0.95 && { share: a3(share) }),
      clip: tools.clipIn(box, origin),
      ...(box.turn && { turn: box.turn }),
    });
    keeps.add(box);
  };
  for (const [n, l] of lights.entries()) {
    if (!(adds || tools.tints(l))) continue;
    const at =
      l.type === "cursor"
        ? pointer
        : l.type === "point" || l.type === "spot" || l.type === "beam"
          ? ([l.x, l.y] as const)
          : null;
    if (l.type === "cursor" && !at) continue;
    for (const box of boxes) {
      if (cuts.length >= tools.most) break;
      if (box.receiverZ !== 0 || !(box.z > 0) || box.opacity <= 0) continue;
      if (skip?.(l, box)) continue;
      if (l.type === "directional") {
        // The sun's shadow (cssShadow): the box offset by shadowStep × z,
        // blur radius 2σ with σ = z × softness (at least 0.5 px).
        if (l.strength * box.opacity < TINT_CUT_ALPHA) continue;
        const [sx, sy] = shadowStep(l);
        cut(n, box, sx * box.z, sy * box.z, 0, Math.max(box.z * l.softness, 0.5));
        continue;
      }
      const extended = tools.stretchedLayers(l, box, view);
      if (extended) {
        // A long light's shadow: the bounding box of its layers, each the
        // caster translated by (dx, dy) and grown by the same spread.
        const { layers, reach } = extended;
        const first = layers[0];
        if (!first || l.strength * box.opacity * reach < TINT_CUT_ALPHA) continue;
        let [x0, x1, y0, y1] = [first.dx, first.dx, first.dy, first.dy];
        for (const layer of layers) {
          x0 = Math.min(x0, layer.dx);
          x1 = Math.max(x1, layer.dx);
          y0 = Math.min(y0, layer.dy);
          y1 = Math.max(y1, layer.dy);
        }
        // The union: centred on the layers' middle, wider by their spacing.
        cut(n, box, (x0 + x1) / 2, (y0 + y1) / 2, first.spread, first.sigma, x1 - x0, y1 - y0);
        continue;
      }
      if (
        !at ||
        (l.type !== "point" && l.type !== "spot" && l.type !== "beam" && l.type !== "cursor")
      )
        continue;
      const [lx, ly] = beams && l.type === "beam" ? beams.beamPoint(l, box.cx, box.cy) : at;
      const cast = pointShadow(
        { lx, ly, height: l.height, size: l.size },
        { ...box, radius: 0 },
        box.z,
        0,
      );
      if (!cast) continue;
      // The shadow's darkness as lampShadow gives it.
      let reach =
        beams && l.type === "beam"
          ? beams.beamReach(l, box.cx, box.cy)
          : falloff(Math.hypot(box.cx - at[0], box.cy - at[1]), l.radius);
      if (l.type === "spot") reach *= spotReach(l, box.cx, box.cy, 0);
      if (l.strength * box.opacity * reach < TINT_CUT_ALPHA) continue;
      // The box-shadow's own box: the caster grown by its spread (the
      // smaller side's growth, so it can be narrower than the cast on one
      // axis), softened as the shadow is: a CSS blur radius B is a Gaussian
      // of σ = B / 2, so the cut fades out with the shadow's own σ.
      const spread = Math.max(Math.min(cast.halfW - box.halfW, cast.halfH - box.halfH), 0);
      cut(n, box, cast.cx - box.cx, cast.cy - box.cy, spread, (cast.sigma * tools.sigmas) / 2);
    }
  }
  return {
    cuts,
    keeps: [...keeps].map((b) => ({
      x: b.cx - b.halfW - origin.x,
      y: b.cy - b.halfH - origin.y,
      w: 2 * b.halfW,
      h: 2 * b.halfH,
      radius: b.radius ?? 0,
      radii: b.radii,
      ...(b.turn && { turn: b.turn }),
      clip: tools.clipIn(b, origin),
    })),
  };
}
