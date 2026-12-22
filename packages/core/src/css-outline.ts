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
 * WebGPU), what stands higher and happens to be in the way included.
 */
import { createDocumentAnchor, zoomOf } from "./anchor.ts";
import { type CutLayer, cutLayers, round } from "./css-layers.ts";
import { CURL_REACH, curlHeight, curlOf } from "./curl.ts";
import type { Light } from "./light.ts";
import { outlineOf } from "./mask-outline.ts";

/** An element CSS cuts, and with it any shadow of its own. */
export interface CutOut {
  /** The element, or the part of a component that is seen. */
  shown: HTMLElement;
  z: number;
  receiverZ: number;
  opacity: number;
  /** Its data-curl, or "". */
  curl: string;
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

const MARK = "data-penumbra-cutout";
/** What says that something may start to move, or has stopped. */
const MOVES = ["transitionrun", "transitionend", "animationstart", "animationend"];
const SVG_NS = "http://www.w3.org/2000/svg";

/**
 * A curled sheet's shadows (data-curl), as SVG: the sheet's edge, each point
 * of it moved as far as its height throws it. An SVG blur is the same all
 * over, so each is drawn twice: close and sharp for where the sheet lies, soft
 * for the corners that are up, each fading into the other along the fold.
 */
export function curlShadows(
  id: string,
  curl: readonly [number, number],
  depth: number,
  unit: readonly CutLayer[],
  w: number,
  h: number,
): string {
  const [hw, hh] = [w / 2, h / 2];
  const steps = 24;
  const edge: [number, number][] = [];
  for (let i = 0; i < steps; i++) edge.push([-hw + (w * i) / steps, -hh]);
  for (let i = 0; i < steps; i++) edge.push([hw, -hh + (h * i) / steps]);
  for (let i = 0; i < steps; i++) edge.push([hw - (w * i) / steps, hh]);
  for (let i = 0; i < steps; i++) edge.push([-hw, hh - (h * i) / steps]);
  const [px, corners] = curl;
  const fold = Math.min(hw, hh, CURL_REACH);
  const far = 4 * (px + depth) + 20;
  // White at the tips of the corners that are up, black from the fold on.
  const tips = [0, 1, 2, 3]
    .filter((c) => (corners >> c) & 1)
    .map((c) => {
      const [x, y] = [c === 1 || c === 2 ? w : 0, c > 1 ? h : 0];
      return (
        `<radialGradient id="${id}-t${c}" gradientUnits="userSpaceOnUse" cx="${x}" cy="${y}" r="${fold}">` +
        `<stop offset=".25" stop-color="#fff"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>` +
        `<rect x="${x ? hw : -far}" y="${y ? hh : -far}" width="${hw + far}" height="${hh + far}" fill="url(#${id}-t${c})"/>`
      );
    })
    .join("");
  const all = `x="${-far}" y="${-far}" width="${w + 2 * far}" height="${h + 2 * far}"`;
  const mask = (name: string, inside: string) =>
    `<mask id="${id}-${name}" maskUnits="userSpaceOnUse" ${all}>${inside}</mask>`;
  const defs =
    mask("up", tips) +
    `<filter id="${id}-not" filterUnits="userSpaceOnUse" ${all} color-interpolation-filters="sRGB"><feColorMatrix values="0 0 0 0 1 0 0 0 0 1 0 0 0 0 1 0 0 0 -1 1"/></filter>` +
    mask("flat", `<g filter="url(#${id}-not)">${tips}</g>`) +
    `<clipPath id="${id}-out"><path clip-rule="evenodd" d="M${-far} ${-far}h${w + 2 * far}v${h + 2 * far}h${-w - 2 * far}zM0 0h${w}v${h}h${-w}z"/></clipPath>`;
  const shadows = unit.map((l, i) => {
    const d = edge
      .map(([x, y]) => {
        const up = depth + curlHeight(curl, hw, hh, x, y);
        return `${round(hw + x + l.dx * up)} ${round(hh + y + l.dy * up)}`;
      })
      .join("L");
    const one = (name: string, up: number) =>
      `<filter id="${id}-${name}${i}" filterUnits="userSpaceOnUse" ${all}><feGaussianBlur stdDeviation="${Math.max(round(l.sigma * up), 0.4)}"/></filter>` +
      `<g mask="url(#${id}-${name})"><path d="M${d}Z" fill="rgb(${l.rgb})" fill-opacity="${l.alpha}" filter="url(#${id}-${name}${i})"/></g>`;
    return one("flat", depth + px * 0.08) + one("up", depth + px * 0.6);
  });
  return `<defs>${defs}</defs><g clip-path="url(#${id}-out)">${shadows.join("")}</g>`;
}

/** `zIndex`: the layers' stacking level (SceneOptions.zIndex). */
export function createCssOutlines(zIndex = 2147483645) {
  const anchor = createDocumentAnchor();
  const style = document.createElement("style");
  style.textContent =
    `[${MARK}] { position: absolute; overflow: visible; pointer-events: none; }` +
    `@media print, (forced-colors: active) { [${MARK}] { display: none; } }`;
  const drawn = new Map<HTMLElement, { svg: SVGSVGElement; html: string; place: string }>();
  let shown: readonly CutOut[] = [];
  let lights: readonly Light[] = [];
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
      const [up, corners] = curlOf(e.curl);
      const curl: [number, number] = [up / k, corners];
      const { path = "" } = outlineOf(el);
      if (!path && !curl[0]) return [];
      const css = getComputedStyle(el);
      const [w, h] = [el.offsetWidth, el.offsetHeight];
      const at = {
        cx: r.left + r.width / 2 + window.scrollX,
        cy: r.top + r.height / 2 + window.scrollY,
      };
      const depth = (e.z - e.receiverZ) / k;
      const shades = (height: number) =>
        cutLayers(height, lights, at).map((l) => ({
          ...l,
          alpha: Math.round(l.alpha * e.opacity * 100) / 100,
        }));
      // What CSS cuts, as it lies. And of a curled sheet the shadow for one px
      // of height: each point of it has a height of its own.
      const layers = path ? shades(depth) : [];
      const unit = curl[0]
        ? shades(100).map((l) => ({
            ...l,
            dx: l.dx / 100,
            dy: l.dy / 100,
            sigma: l.sigma / 100,
          }))
        : [];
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
      const place =
        `left:${at.cx - (w * k) / 2 - anchor.left}px;top:${at.cy - (h * k) / 2}px;width:${w * k}px;height:${h * k}px;` +
        `z-index:${zIndex};opacity:${opacity};transform:${css.transform};rotate:${css.rotate};scale:${css.scale};` +
        (cut.some((v) => v > -9999)
          ? `clip-path:inset(${cut.map((v) => `${v}px`).join(" ")});`
          : "");
      return [
        {
          el,
          layers,
          unit,
          path,
          curl,
          depth,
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
    for (const { el, layers, unit, path, curl, depth, place, w, h, right, bottom } of next) {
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
      const html =
        (path && `${shadowFilter(id, layers, w, h)}<g filter="url(#${id})">${path}</g>`) +
        (curl[0] ? curlShadows(id, curl, depth, unit, w, h) : "");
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
    paint(elements: readonly CutOut[], next: readonly Light[]) {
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
