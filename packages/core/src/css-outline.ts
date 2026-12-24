/**
 * The shadows of cut-out elements (`clip-path`, `mask`) without WebGPU, loaded
 * by the CSS fallback with a page's first. CSS cuts such an element's
 * box-shadow off with the rest of it, and a filter's shadow too. So the engine
 * draws it beside the element: an SVG over the page with the same outline
 * (mask-outline.ts), drawn once for each light,
 *
 *   moved, made larger and blurred as that light throws it
 *   only where a spotlight or a beam shines                 (a mask, its picture)
 *   and none of it where the outline itself is              (a mask)
 *
 * so the element is not touched. It lies over everything (as shade does with
 * WebGPU), but for what covers the element: that is cut out of it.
 */
import { createDocumentAnchor, zoomOf } from "./anchor.ts";
import { apart } from "./css-bars.ts";
import { type CutLayer, cutLayers, type Lamps, round } from "./css-layers.ts";
import type { Light } from "./light.ts";
import { outlineOf } from "./mask-outline.ts";

/** An element CSS cuts, and with it any shadow of its own. */
export interface CutOut {
  /** The element, or the part of a component that is seen. */
  shown: HTMLElement;
  z: number;
  receiverZ: number;
  opacity: number;
  /** How far it is turned, radians clockwise: its shadows turn with it, and are turned back. */
  turn?: number;
}

/** A picture of where a cone's light is, px from the shape's corner. */
export interface Cone {
  href: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * The shadows of `path`, a shape of w × h px, as SVG: one for each layer, where the shape
 * itself isn't. A lamp's is larger than the shape, about its middle, and a spotlight's or
 * a beam's is only where that shines (`coneOf`). `turn`, `scale`: how far the shape is
 * turned, radians, and how large it is drawn, for the picture of the cone: that isn't.
 */
export function shadowsOf(
  id: string,
  path: string,
  layers: readonly CutLayer[],
  w: number,
  h: number,
  coneOf?: (light: Light) => Cone | null,
  turn = 0,
  scale = 1,
): string {
  const defs: string[] = [];
  let [far, all] = [0, ""];
  layers.forEach((l, i) => {
    const s = l.scale ?? 1;
    const more = [((s - 1) * w) / 2, ((s - 1) * h) / 2];
    // As far as three times the blur and the way it falls: past that is nothing.
    const soft = 3 * l.sigma;
    const reach = Math.ceil(soft + Math.max(Math.abs(l.dx), Math.abs(l.dy)) + Math.max(...more));
    far = Math.max(far, reach);
    defs.push(
      `<filter id="${id}-${i}" filterUnits="userSpaceOnUse" x="${-reach}" y="${-reach}" ` +
        `width="${w + 2 * reach}" height="${h + 2 * reach}" color-interpolation-filters="sRGB">` +
        `<feGaussianBlur in="SourceAlpha" stdDeviation="${l.sigma}" result="b"/>` +
        `<feFlood flood-color="rgb(${l.rgb})" flood-opacity="${l.alpha}"/>` +
        `<feComposite in2="b" operator="in"/></filter>`,
    );
    const move = `translate(${round(l.dx - (more[0] ?? 0))} ${round(l.dy - (more[1] ?? 0))})`;
    const shade = `<g filter="url(#${id}-${i})"><g transform="${move}${s === 1 ? "" : ` scale(${s})`}">${path}</g></g>`;
    const cone = l.cone && coneOf?.(l.cone);
    if (l.cone && !cone) return;
    if (cone) {
      const undo = `${scale === 1 ? "" : `scale(${Math.round(1e4 / scale) / 1e4}) `}rotate(${round((-turn * 180) / Math.PI)})`;
      const back =
        turn || scale !== 1
          ? ` transform="translate(${w / 2} ${h / 2}) ${undo} translate(${-w / 2} ${-h / 2})"`
          : "";
      defs.push(
        `<mask id="${id}-c${i}" ${EVERYWHERE} style="mask-type:alpha">` +
          `<image href="${cone.href}" x="${round(cone.x)}" y="${round(cone.y)}" width="${round(cone.w)}" height="${round(cone.h)}" preserveAspectRatio="none"${back}/></mask>`,
      );
    }
    all += cone ? `<g mask="url(#${id}-c${i})">${shade}</g>` : shade;
  });
  if (!all) return "";
  const whole = `x="${-far}" y="${-far}" width="${w + 2 * far}" height="${h + 2 * far}"`;
  defs.push(
    `<mask id="${id}" maskUnits="userSpaceOnUse" ${whole}><rect ${whole} fill="#fff"/>${path}</mask>`,
  );
  return `<defs>${defs.join("")}</defs><g mask="url(#${id})">${all}</g>`;
}
const EVERYWHERE = 'maskUnits="userSpaceOnUse" x="-9999" y="-9999" width="19998" height="19998"';

/** What is painted over an element, and whether some of it stays while the page scrolls. */
type Over = (el: HTMLElement) => { all: HTMLElement[]; stays: boolean };

/** The lamps of css-renderer.ts, and the picture of a cone, as CSS has it: from the page's corner. */
export interface OutlineLamps extends Lamps {
  coneOf(light: Light): string | undefined;
}

/** How large a style draws its element, by itself. */
export function ownScale(css: Pick<CSSStyleDeclaration, "transform" | "scale">): number {
  const [, a = "1", b = "0"] = /^matrix\(([^,]+), ([^,]+)/.exec(css.transform) ?? [];
  return Math.hypot(Number(a), Number(b)) * (Number.parseFloat(css.scale) || 1) || 1;
}

const MARK = "data-penumbra-cutout";
/** What says that something may start to move, or has stopped. */
const MOVES = ["transitionrun", "transitionend", "animationstart", "animationend"];
const SVG_NS = "http://www.w3.org/2000/svg";

/** `zIndex`: the layers' stacking level (SceneOptions.zIndex). */
export function createCssOutlines(zIndex = 2147483645) {
  const anchor = createDocumentAnchor();
  const style = document.createElement("style");
  style.textContent =
    // (Whatever the page's stylesheet says of its own icons.)
    `[${MARK}] { all: initial; position: absolute; overflow: visible; pointer-events: none; }` +
    `[${MARK}] path { fill: #000; stroke: none; opacity: 1; }` +
    `@media print, (forced-colors: active) { [${MARK}] { display: none; } }`;
  const drawn = new Map<HTMLElement, { svg: SVGSVGElement; html: string; place: string }>();
  let shown: readonly CutOut[] = [];
  let lights: readonly Light[] = [];
  let over: Over | undefined;
  let lamps: OutlineLamps | undefined;
  let frame = 0;
  let count = 0;
  // Some stay where they are while the page scrolls, or are in a box that does.
  let held = false;

  const paint = () => {
    frame = 0;
    held = false;
    // Reads first, then writes.
    const next = shown.flatMap((e) => {
      const el = e.shown;
      const r = el.getBoundingClientRect();
      if (!(r.width && r.height) || !el.checkVisibility?.({ visibilityProperty: true })) return [];
      // Its layout's px are k of the page's (CSS zoom). The SVG is drawn in
      // its own, so what is in the page's, heights and shadows, is over k.
      const k = zoomOf(el);
      const { path = "" } = outlineOf(el);
      if (!path) return [];
      const css = getComputedStyle(el);
      const [w, h] = [el.offsetWidth, el.offsetHeight];
      const at = {
        cx: r.left + r.width / 2 + window.scrollX,
        cy: r.top + r.height / 2 + window.scrollY,
      };
      const depth = (e.z - e.receiverZ) / k;
      const [cos, sin] = [Math.cos(e.turn ?? 0), Math.sin(e.turn ?? 0)];
      const px = (v: number) => Math.round(v * 10) / 10;
      const layers = cutLayers(depth, lights, at, lamps, e.z).map((l) => ({
        ...l,
        ...(e.turn && { dx: px(l.dx * cos + l.dy * sin), dy: px(l.dy * cos - l.dx * sin) }),
        alpha: Math.round(l.alpha * e.opacity * 100) / 100,
      }));
      // What of it a scroll box or a card lets be seen, from its own box.
      const cut = [-9999, -9999, -9999, -9999]; // top, right, bottom, left
      let opacity = Number(css.opacity);
      for (let a: Element | null = el; a && a !== document.body; a = a.parentElement) {
        const own = getComputedStyle(a);
        if (/fixed|sticky/.test(own.position)) held = true;
        if (a === el) continue;
        opacity *= Number(own.opacity);
        if (own.overflow === "visible") continue;
        const b = a.getBoundingClientRect();
        const past = [b.top - r.top, r.right - b.right, r.bottom - b.bottom, b.left - r.left];
        past.forEach((v, i) => {
          cut[i] = Math.max(cut[i] as number, Math.round(v));
        });
      }
      // And what lies over it. (Not of one that is turned: this turns with it.)
      const above = css.transform === "none" && !e.turn ? over?.(el) : undefined;
      held ||= !!above?.stays;
      const [t = 0, rt = 0, bt = 0, lt = 0] = cut;
      // (Even-odd: only as far as the outer box goes, and none over another.)
      const right = w * k - rt;
      const low = h * k - bt;
      const boxes = (above?.all ?? []).flatMap((a) => {
        const b = a.getBoundingClientRect();
        const [x, y] = [Math.max(b.left - r.left, lt), Math.max(b.top - r.top, t)];
        const [bw, bh] = [
          Math.min(b.right - r.left, right) - x,
          Math.min(b.bottom - r.top, low) - y,
        ];
        return bw > 0 && bh > 0 ? [{ x, y, w: bw, h: bh, radii: [] }] : [];
      });
      const windows = apart(boxes).map(
        (b) => `M${px(b.x)} ${px(b.y)}h${px(b.w)}v${px(b.h)}h${px(-b.w)}z`,
      );
      const clip = windows.length
        ? `clip-path:path(evenodd,"M${lt} ${t}H${px(right)}V${px(low)}H${lt}z${windows.join("")}");`
        : cut.some((v) => v > -9999)
          ? `clip-path:inset(${cut.map((v) => `${v}px`).join(" ")});`
          : "";
      const place =
        `left:${at.cx - (w * k) / 2 - anchor.left}px;top:${at.cy - (h * k) / 2}px;width:${w * k}px;height:${h * k}px;` +
        `z-index:${zIndex};opacity:${opacity};transform:${css.transform};rotate:${css.rotate};scale:${css.scale};` +
        clip;
      return [
        {
          el,
          layers,
          path,
          place,
          w,
          h,
          turn: e.turn ?? 0,
          k,
          // (A `transform` or `scale` of its own: the picture is drawn with it.)
          scale: ownScale(css),
          from: [at.cx - (w * k) / 2, at.cy - (h * k) / 2] as const,
          bottom: at.cy + r.height,
          right: at.cx + r.width,
        },
      ];
    });
    const now = new Set(next.map((n) => n.el));
    for (const [el, d] of drawn)
      if (!now.has(el)) {
        d.svg.remove();
        drawn.delete(el);
      }
    if (next.length && !style.isConnected) {
      document.head.append(style);
      anchor.mount();
    }
    for (const { el, layers, path, place, w, h, k, turn, scale, from, right, bottom } of next) {
      anchor.fit(0, right, bottom);
      let d = drawn.get(el);
      if (!d) {
        const svg = document.createElementNS(SVG_NS, "svg");
        svg.id = `penumbra-cutout-${count++}`;
        svg.setAttribute(MARK, "");
        anchor.box.append(svg);
        d = { svg, html: "", place: "" };
        drawn.set(el, d);
      }
      const id = `${d.svg.id}-shade`;
      const coneOf = (light: Light): Cone | null => {
        const [, href = "", x, y, cw, ch] =
          /url\("(.+?)"\) (-?[\d.]+)px (-?[\d.]+)px \/ ([\d.]+)px ([\d.]+)px/.exec(
            lamps?.coneOf(light) ?? "",
          ) ?? [];
        return href
          ? {
              href,
              x: (Number(x) - from[0]) / k,
              y: (Number(y) - from[1]) / k,
              w: Number(cw) / k,
              h: Number(ch) / k,
            }
          : null;
      };
      const html = shadowsOf(id, path, layers, w, h, coneOf, turn, scale);
      d.svg.setAttribute("viewBox", `0 0 ${w} ${h}`);
      if (html !== d.html) d.svg.innerHTML = d.html = html;
      if (place !== d.place) d.svg.style.cssText = d.place = place;
    }
    // While something moves one of them, or what it is in, the next frame too.
    const moves = (a: Animation) => {
      const target = (a.effect as KeyframeEffect | null)?.target;
      return a.playState === "running" && !!target && next.some((n) => target.contains(n.el));
    };
    if (next.length && document.getAnimations().some(moves)) schedule();
  };
  const schedule = () => {
    if (!frame) frame = requestAnimationFrame(paint);
  };
  const onScroll = (e: Event) => {
    if (held || e.target !== document) schedule();
  };
  const sizes = new ResizeObserver(schedule);
  window.addEventListener("resize", schedule, { passive: true });
  document.addEventListener("scroll", onScroll, { passive: true, capture: true });
  for (const type of MOVES) document.addEventListener(type, schedule, { passive: true });

  return {
    /** Draw them for these elements and lights, in the next frame. */
    paint(
      elements: readonly CutOut[],
      next: readonly Light[],
      covers?: Over,
      known?: OutlineLamps,
    ) {
      over = covers;
      lamps = known;
      if (elements !== shown) {
        sizes.disconnect();
        sizes.observe(document.body);
        for (const e of elements) sizes.observe(e.shown);
      }
      shown = elements;
      lights = next;
      schedule();
    },
    destroy() {
      if (frame) cancelAnimationFrame(frame);
      sizes.disconnect();
      window.removeEventListener("resize", schedule);
      document.removeEventListener("scroll", onScroll, { capture: true });
      for (const type of MOVES) document.removeEventListener(type, schedule);
      anchor.destroy();
      style.remove();
    },
  };
}
