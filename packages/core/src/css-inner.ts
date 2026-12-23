// The shadows on what is lit, by night and without WebGPU: of a button on its card, of
// the walls of a field. Loaded with css-covers.ts.
import type { LampBox, LampView, landing, ViewRect, Window4 } from "./css-renderer.ts";
import type { Light, PointLight, SpotLight } from "./light.ts";
import { pointShadow } from "./shadow.ts";

/** What this needs of css-renderer.ts, handed over: importing it back would cut that chunk in two. */
interface Tools {
  landing: typeof landing;
  isLamp(l: Light): boolean;
  /** Px of a CSS blur for each px of σ. */
  sigmas: number;
  /** How many there may be. */
  most: number;
}

/**
 * The shadows of `boxes` on something that is lit, and those of the walls of what
 * is cut in, to be taken out of the light that a night's lamps add: that lies over
 * the elements, and over the shadows on them. Each by the lamp that gives it the most.
 * `on`: the face it falls on, document px. And the `faces` of those that another's
 * shadow would cross: that falls between them, below their tops (`face`: it has one
 * that nothing stands on).
 */
export function innerCuts(
  tools: Tools,
  boxes: readonly { box: LampBox; on?: Window4 | undefined; face?: boolean }[],
  lights: readonly Light[],
  view: LampView,
  origin: { x: number; y: number },
): { cuts: ViewRect[]; faces: ViewRect[] } {
  const out: ViewRect[] = [];
  for (const { box, on } of boxes) {
    if (out.length >= tools.most) break;
    const cutIn = box.z < box.receiverZ;
    if (box.turn || box.opacity <= 0 || box.z === box.receiverZ || !(cutIn || on)) continue;
    let [all, most] = [0, 0];
    let lamp: PointLight | SpotLight | undefined;
    for (const l of lights) {
      const e = tools.isLamp(l) ? l.intensity * tools.landing(l, box.cx, box.cy, null, view) : 0;
      all += e;
      if (e > most && (l.type === "point" || l.type === "spot")) [most, lamp] = [e, l];
    }
    const cast =
      lamp &&
      pointShadow(
        { lx: lamp.x, ly: lamp.y, height: lamp.height, size: lamp.size },
        { ...box, radius: 0 },
        Math.max(box.z, box.receiverZ),
        Math.min(box.z, box.receiverZ),
      );
    if (!cast || most < 0.05) continue;
    const spread = Math.max(Math.min(cast.halfW - box.halfW, cast.halfH - box.halfH), 0);
    const blur = (cast.sigma * tools.sigmas) / 2;
    const [dx, dy] = [cast.cx - box.cx, cast.cy - box.cy];
    const own = { w: 2 * box.halfW, h: 2 * box.halfH, radius: box.radius ?? 0 };
    const thrown = {
      w: own.w + 2 * spread,
      h: own.h + 2 * spread,
      radius: own.radius + spread,
    };
    const [x, y] = [box.cx - box.halfW - origin.x, box.cy - box.halfH - origin.y];
    const share =
      most < 0.95 * all || box.opacity < 0.95
        ? Math.round((most / all) * box.opacity * 100) / 100
        : 0;
    // A shadow without what casts it; or a hole without the light that falls in.
    const [a, b] = cutIn ? [own, thrown] : [thrown, own];
    const side = cutIn ? 1 : -1;
    const at = cutIn ? { x, y } : { x: x + dx - spread, y: y + dy - spread };
    const clip = [on, box.clip].filter((c) => !!c);
    out.push({
      ...at,
      ...a,
      blur: cutIn ? 0 : blur,
      ...(share && { share }),
      less: { ...b, x: side * (dx - spread), y: side * (dy - spread), blur: cutIn ? blur : 0 },
      clip: clip.length
        ? ([0, 1, 2, 3].map(
            (i) =>
              Math[i < 2 ? "max" : "min"](...clip.map((c) => c[i as 0])) -
              (i % 2 ? origin.y : origin.x),
          ) as unknown as Window4)
        : undefined,
    });
  }
  const faces = boxes.flatMap(({ box, on, face }) => {
    if (!on || !face || box.turn || box.z <= box.receiverZ) return [];
    const [w, h] = [2 * box.halfW, 2 * box.halfH];
    const [x, y] = [box.cx - box.halfW - origin.x, box.cy - box.halfH - origin.y];
    const crossed = out.some(
      (c) =>
        Math.hypot(c.x + (c.less?.x ?? 0) - x, c.y + (c.less?.y ?? 0) - y) > 1 && // (not its own)
        c.x < x + w &&
        c.x + c.w > x &&
        c.y < y + h &&
        c.y + c.h > y,
    );
    const clip = box.clip?.map((v, i) => v - (i % 2 ? origin.y : origin.x));
    return crossed
      ? [
          {
            x,
            y,
            w,
            h,
            radius: box.radius ?? 0,
            radii: box.radii,
            clip: clip as Window4 | undefined,
          },
        ]
      : [];
  });
  return { cuts: out, faces };
}
