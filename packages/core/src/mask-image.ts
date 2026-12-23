// Pictures and icons that cast their own shape (data-depth-shape="alpha"), as
// the page shows them: loaded by mask-registry.ts with the first.
//
// An SVG is drawn again as an image of its own, where neither the page's
// stylesheets nor its other SVGs exist. So what they say goes with it: the
// computed style of each part, and what it refers to by id (a sprite's
// symbols, masks, gradients). Only its alpha is used, so colours matter for
// how clear they are and no more.
import { sizeOf } from "./frame.ts";
import type { svgImage } from "./mask-registry.ts";

/** Handed over, not imported: see `Tools` in css-near.ts. */
type Draw = typeof svgImage;

/** Drawn at this many px per CSS px. */
const SCALE = 2;
/** What decides which of an SVG's pixels are there. */
const SHAPED = [
  "display",
  "visibility",
  "opacity",
  "color",
  "fill",
  "fill-opacity",
  "fill-rule",
  "clip-rule",
  "clip-path",
  "mask",
  "stroke",
  "stroke-width",
  "stroke-opacity",
  "stroke-linecap",
  "stroke-linejoin",
  "stroke-dasharray",
  "stroke-dashoffset",
  "stroke-miterlimit",
  "vector-effect",
  "transform",
  "transform-origin",
  "transform-box",
  "font",
  "text-anchor",
];
/** Those that say where the icon is on the page, not what it is. */
const PLACES = /^(transform|opacity|display|mask$|clip-path|visibility)/;
/** An SVG of more parts than this is a drawing: its own attributes will do. */
const PARTS_MAX = 400;

/** The ids an SVG's markup refers to, but doesn't have. */
export function missingIds(markup: string): string[] {
  const has = new Set([...markup.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]));
  const wants = [
    ...markup.matchAll(/url\((?:&quot;|["'])?#([^)"'&]+)/g),
    ...markup.matchAll(/href="#([^"]+)"/g),
  ].map((m) => m[1] as string);
  return [...new Set(wants)].filter((id) => !has.has(id));
}

/** The symbols of a sprite in a file of its own, asked for once. */
const files = new Map<string, Promise<Document>>();
const fileOf = (url: string) => {
  let file = files.get(url);
  if (!file) {
    file = fetch(url).then(async (r) => {
      if (!r.ok) throw new Error(`${r.status} ${url}`);
      return new DOMParser().parseFromString(await r.text(), "image/svg+xml");
    });
    file.catch(() => files.delete(url)); // (another time, perhaps)
    files.set(url, file);
  }
  return file;
};

async function svgOf(
  el: SVGElement,
  width: number,
  height: number,
  draw: Draw,
): Promise<ImageBitmap> {
  const clone = el.cloneNode(true) as SVGElement;
  const parts = [el, ...el.querySelectorAll<SVGElement>("*")];
  const copies = [clone, ...clone.querySelectorAll<SVGElement>("*")];
  // Its page placement (position, left, transform…) would move the drawing
  // inside its own image: the clone is drawn at the origin.
  clone.removeAttribute("style");
  clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  clone.setAttribute("width", String(width));
  clone.setAttribute("height", String(height));
  // (All read before any is written.)
  const styles = (parts.length > PARTS_MAX ? [el] : parts).map((part) => {
    const style = getComputedStyle(part);
    return SHAPED.filter((name) => part !== el || !PLACES.test(name))
      .map((name) => [name, style.getPropertyValue(name)] as const)
      .filter(([, value]) => value);
  });
  styles.forEach((style, i) => {
    for (const [name, value] of style) copies[i]?.style?.setProperty(name, value);
  });

  const defs = document.createElementNS("http://www.w3.org/2000/svg", "defs");
  clone.prepend(defs);
  // Symbols in another file: that file's part comes with it.
  for (const use of clone.querySelectorAll("use")) {
    const href = use.getAttribute("href") ?? use.getAttribute("xlink:href") ?? "";
    const [file, id] = href.split("#");
    if (!file || !id) continue;
    const symbol = (await fileOf(new URL(file, document.baseURI).href)).getElementById(id);
    if (!symbol) throw new Error(`no #${id} in ${file}`);
    defs.append(document.importNode(symbol, true));
    use.removeAttribute("xlink:href");
    use.setAttribute("href", `#${id}`);
  }
  const write = () => new XMLSerializer().serializeToString(clone);
  const home = el.getRootNode() as Document | ShadowRoot;
  // What it refers to may refer to more.
  for (let round = 0; round < 4; round++) {
    const found = missingIds(write()).flatMap(
      (id) => home.getElementById(id) ?? document.getElementById(id) ?? [],
    );
    if (!found.length) break;
    for (const one of found) defs.append(one.cloneNode(true));
  }
  return draw(write());
}

/** Where a picture is in its box (`object-fit`, `object-position`), px. */
export function fitted(
  fit: string,
  position: string,
  [w, h]: readonly [number, number],
  [nw, nh]: readonly [number, number],
): [x: number, y: number, w: number, h: number] {
  if (!(nw > 0 && nh > 0) || !/contain|cover|none|scale-down/.test(fit)) return [0, 0, w, h];
  const contain = Math.min(w / nw, h / nh);
  const k =
    fit === "cover"
      ? Math.max(w / nw, h / nh)
      : fit === "none"
        ? 1
        : fit === "scale-down"
          ? Math.min(contain, 1)
          : contain;
  const [across = "50%", down = "50%"] = position.split(" ");
  // A percentage is of the room that is left (less than none, if it is cut off).
  const at = (raw: string, room: number) =>
    (Number.parseFloat(raw) || 0) * (raw.endsWith("%") ? room / 100 : 1);
  return [at(across, w - nw * k), at(down, h - nh * k), nw * k, nh * k];
}

async function pictureOf(el: HTMLImageElement): Promise<ImageBitmap> {
  await el.decode();
  const [w, h] = sizeOf(el);
  const canvas = new OffscreenCanvas(Math.max(w * SCALE, 1), Math.max(h * SCALE, 1));
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return createImageBitmap(el);
  ctx.scale(SCALE, SCALE);
  const style = getComputedStyle(el);
  const px = (name: string) => Number.parseFloat(style.getPropertyValue(name)) || 0;
  const side = (name: string) => px(`padding-${name}`) + px(`border-${name}-width`);
  // Its corners, and what is behind it.
  const corner = (name: string) => {
    const [x = "0", y = x] = style.getPropertyValue(`border-${name}-radius`).split(" ");
    const of = (raw: string, size: number) =>
      (Number.parseFloat(raw) || 0) * (raw.endsWith("%") ? size / 100 : 1);
    return { x: of(x, w), y: of(y, h) };
  };
  ctx.beginPath();
  ctx.roundRect(0, 0, w, h, ["top-left", "top-right", "bottom-right", "bottom-left"].map(corner));
  ctx.clip();
  ctx.fillStyle = style.backgroundColor;
  ctx.fillRect(0, 0, w, h);
  const [left, top] = [side("left"), side("top")];
  const inner = [w - left - side("right"), h - top - side("bottom")] as const;
  ctx.beginPath();
  ctx.rect(left, top, ...inner);
  ctx.clip();
  const [x, y, across, down] = fitted(style.objectFit, style.objectPosition, inner, [
    el.naturalWidth,
    el.naturalHeight,
  ]);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(el, left + x, top + y, across, down);
  return createImageBitmap(canvas); // throws for one of another site's, without CORS
}

/** An image or an inline SVG, w × h px, as the page shows it. */
export const alphaImage = (el: Element, w: number, h: number, draw: Draw): Promise<ImageBitmap> =>
  el instanceof HTMLImageElement ? pictureOf(el) : svgOf(el as SVGElement, w, h, draw);
