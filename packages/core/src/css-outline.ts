/**
 * The shadows of cut-out elements (`clip-path`, `mask`) without WebGPU, loaded
 * by the CSS fallback with a page's first. CSS cuts such an element's
 * box-shadow off with the rest of it, and a filter's shadow too. So the engine
 * draws it beside the element: an SVG over the page with the same outline
 * (mask-outline.ts), of which a filter leaves only the shadows,
 *
 *   the outline, moved and blurred as each light throws it  (offset, blur, flood)
 *   and none of it where the outline itself is              (out)
 *
 * so the element is not touched. It lies over everything (as shade does with
 * WebGPU), but for what covers the element: that is cut out of it.
 */
import { createDocumentAnchor, zoomOf } from "./anchor.ts";
import { apart } from "./css-bars.ts";
import { type CutLayer, cutLayers } from "./css-layers.ts";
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

/** The filter that leaves of a shape (w × h px) its shadows, none where it is itself. */
export function shadowFilter(
  id: string,
  layers: readonly CutLayer[],
  w: number,
  h: number,
): string {
  const shades = layers
    .map(
      (l, i) =>
        `<feGaussianBlur in="SourceAlpha" stdDeviation="${l.sigma}"/>` +
        `<feOffset dx="${l.dx}" dy="${l.dy}" result="b${i}"/>` +
        `<feFlood flood-color="rgb(${l.rgb})" flood-opacity="${l.alpha}"/>` +
        `<feComposite in2="b${i}" operator="in" result="s${i}"/>`,
    )
    .join("");
  const merged = layers.map((_, i) => `<feMergeNode in="s${i}"/>`).join("");
  // As far as three times the blur and the way it falls: past that is nothing.
  const reach = Math.ceil(
    Math.max(0, ...layers.map((l) => 3 * l.sigma + Math.max(Math.abs(l.dx), Math.abs(l.dy)))),
  );
  return (
    `<filter id="${id}" filterUnits="userSpaceOnUse" x="${-reach}" y="${-reach}" ` +
    `width="${w + 2 * reach}" height="${h + 2 * reach}" color-interpolation-filters="sRGB">` +
    `${shades}<feMerge>${merged}</feMerge><feComposite in2="SourceAlpha" operator="out"/></filter>`
  );
}

/** What is painted over an element, and whether some of it stays while the page scrolls. */
type Over = (el: HTMLElement) => { all: HTMLElement[]; stays: boolean };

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
      const layers = cutLayers(depth, lights, at).map((l) => ({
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
    for (const { el, layers, path, place, w, h, right, bottom } of next) {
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
      const html = `${shadowFilter(id, layers, w, h)}<g filter="url(#${id})">${path}</g>`;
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
    paint(elements: readonly CutOut[], next: readonly Light[], covers?: Over) {
      over = covers;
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
