/**
 * What only a rendered page can tell: which element is the hero, and whether
 * the text can still be read once the page is lit. Both functions named
 * `…InPage` run in the browser (Playwright serialises them), so they use
 * nothing from this module.
 */

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * The element a page is about: of the raised elements on the first screen,
 * the one with the most area, weighted toward the top and the middle, that
 * isn't a bar across the page or most of the page itself. The page can say
 * so itself: `[data-hero]`, or an id or class of "hero". Null if nothing is
 * raised.
 */
export function heroInPage(): Box | null {
  const w = innerWidth;
  const h = innerHeight;
  const boxOf = (el: Element) => {
    const r = el.getBoundingClientRect();
    return { x: r.left + scrollX, y: r.top + scrollY, width: r.width, height: r.height };
  };
  const fits = (b: Box) =>
    b.width >= 80 && b.height >= 48 && b.y < h && b.width * b.height < 0.7 * w * h;
  const named = document.querySelector("[data-hero], #hero, .hero");
  if (named && fits(boxOf(named))) return boxOf(named);
  let best: Box | null = null;
  let most = 0;
  for (const el of document.querySelectorAll("[data-depth]")) {
    const b = boxOf(el);
    if (!fits(b) || (b.width > 0.9 * w && b.height < 0.2 * h)) continue;
    const down = Math.min(Math.max((b.y + b.height / 2) / h, 0), 1);
    const aside = Math.abs(b.x + b.width / 2 - w / 2) / w; // 0 middle, 0.5 edge
    const score = b.width * b.height * (1.3 - down * 0.6) * (1.2 - aside);
    if (score > most) {
      most = score;
      best = b;
    }
  }
  return best;
}

export interface Label {
  text: string;
  /** Font size ≥ 24 px, or ≥ 18.66 px and bold: WCAG's large text. */
  large: boolean;
  box: Box;
}

/** The lines of text on the first screen, with the boxes their glyphs take. */
export function labelsInPage(): Label[] {
  const out: Label[] = [];
  // The page, and the shadow roots of its web components.
  const pages: (Document | ShadowRoot)[] = [document];
  for (const page of pages)
    for (const el of page.querySelectorAll("*")) if (el.shadowRoot) pages.push(el.shadowRoot);
  const texts = pages.flatMap((page) => {
    const walker = document.createTreeWalker(
      page === document ? document.body : page,
      NodeFilter.SHOW_TEXT,
    );
    const found: Node[] = [];
    for (let n = walker.nextNode(); n; n = walker.nextNode()) found.push(n);
    return found;
  });
  for (const n of texts) {
    if (out.length >= 200) break;
    const text = n.textContent?.replace(/\s+/g, " ").trim() ?? "";
    const el = n.parentElement ?? (n.getRootNode() as Partial<ShadowRoot>).host;
    if (!text || !el || el.closest("script, style, noscript, [aria-hidden='true']")) continue;
    const style = getComputedStyle(el);
    if (style.visibility === "hidden" || Number(style.opacity) === 0) continue;
    const size = Number.parseFloat(style.fontSize);
    const large = size >= 24 || (size >= 18.66 && Number(style.fontWeight) >= 700);
    const range = document.createRange();
    range.selectNodeContents(n);
    for (const r of range.getClientRects()) {
      if (r.width < 6 || r.height < 6 || r.top < 0 || r.left < 0) continue;
      if (r.bottom > innerHeight || r.right > innerWidth) continue;
      out.push({
        text: text.slice(0, 60),
        large,
        box: { x: r.left, y: r.top, width: r.width, height: r.height },
      });
    }
  }
  return out;
}

export interface DimLabel {
  text: string;
  /** Contrast ratio as designed, and lit, where it is worst. */
  before: number;
  after: number;
  /** Where that is, viewport px. */
  x: number;
  y: number;
}

/**
 * Text that was readable and no longer is once lit. In each ~64 px stretch
 * of a line the darkest and lightest pixels are the glyphs and what is
 * behind them (whichever way round), so their WCAG contrast is the label's
 * there; the worst stretch counts, since a slat of shadow across a word
 * hides that word. The screenshots are 1 px per CSS px. A stretch that was
 * already below its threshold (4.5, large text 3) in the unlit page is the
 * page's own problem and isn't reported.
 */
export async function dimLabelsInPage(input: {
  before: string;
  after: string;
  labels: Label[];
}): Promise<DimLabel[]> {
  const read = async (png: string) => {
    const bytes = Uint8Array.from(atob(png), (c) => c.charCodeAt(0));
    const bitmap = await createImageBitmap(new Blob([bytes], { type: "image/png" }));
    const ctx = new OffscreenCanvas(bitmap.width, bitmap.height).getContext("2d");
    if (!ctx) throw new Error("no 2d context");
    ctx.drawImage(bitmap, 0, 0);
    return ctx.getImageData(0, 0, bitmap.width, bitmap.height);
  };
  const [before, after] = [await read(input.before), await read(input.after)];
  const linear = (v: number) => (v <= 10 ? v / 3294.6 : ((v / 255 + 0.055) / 1.055) ** 2.4);
  const contrast = (image: ImageData, x0: number, x1: number, y0: number, y1: number) => {
    let lo = 1;
    let hi = 0;
    for (let y = y0; y < y1; y++)
      for (let x = x0; x < x1; x++) {
        const i = (y * image.width + x) * 4;
        const [r = 0, g = 0, b = 0] = [image.data[i], image.data[i + 1], image.data[i + 2]];
        const l = 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
        lo = Math.min(lo, l);
        hi = Math.max(hi, l);
      }
    return (hi + 0.05) / (lo + 0.05);
  };
  const worst = new Map<string, DimLabel>();
  for (const { text, large, box } of input.labels) {
    const need = large ? 3 : 4.5;
    const y0 = Math.floor(box.y);
    const y1 = Math.min(Math.ceil(box.y + box.height), after.height);
    const n = Math.max(Math.round(box.width / 64), 1);
    for (let k = 0; k < n; k++) {
      const x0 = Math.floor(box.x + (box.width * k) / n);
      const x1 = Math.min(Math.ceil(box.x + (box.width * (k + 1)) / n), after.width);
      const was = contrast(before, x0, x1, y0, y1);
      const now = contrast(after, x0, x1, y0, y1);
      if (was < need || now >= need) continue;
      const known = worst.get(text);
      if (!known || now < known.after)
        worst.set(text, {
          text,
          before: Math.round(was * 10) / 10,
          after: Math.round(now * 10) / 10,
          x: Math.round((x0 + x1) / 2),
          y: Math.round((y0 + y1) / 2),
        });
    }
  }
  return [...worst.values()].sort((a, b) => a.after - b.after);
}

export interface OwnShadow {
  /** The element, as a selector says it. */
  element: string;
  /** Its own `box-shadow`, as computed. */
  shadow: string;
}

/**
 * Lit elements with a soft shadow of their own from some stylesheet, one of
 * each kind: beside the one their data-depth casts it is a second, which
 * ignores the light. Run it without the engine's own stylesheets. (A ring,
 * which has no blur, and an inset shadow are something else.)
 */
export function ownShadowsInPage(): OwnShadow[] {
  const found = new Map<string, OwnShadow>();
  // The page, and the shadow roots of its web components.
  const pages: (Document | ShadowRoot)[] = [document];
  for (const page of pages)
    for (const el of page.querySelectorAll("*")) if (el.shadowRoot) pages.push(el.shadowRoot);
  // "rgba(0, 0, 0, 0.1) 0px 10px 15px -3px, …": the colour, x, y, blur, spread.
  const softOf = (el: Element) =>
    getComputedStyle(el)
      .boxShadow.split(/,(?![^(]*\))/)
      .find((layer) => {
        const blur = layer.match(/-?[\d.]+px/g)?.[2];
        const clear = /rgba\([^)]*, 0\)|\/ 0\)/.test(layer);
        return Number.parseFloat(blur ?? "0") > 0 && !clear && !layer.includes("inset");
      });
  const areaOf = (el: Element) => {
    const { width, height } = el.getBoundingClientRect();
    return width * height;
  };
  const lit = pages.flatMap((page) => [...page.querySelectorAll<HTMLElement>("[data-depth]")]);
  for (const el of lit) {
    if (!(Number.parseFloat(el.dataset.depth ?? "") > 0)) continue;
    // A web component's is on the box it draws in its shadow root.
    const parts = [...(el.shadowRoot?.querySelectorAll("*") ?? [])];
    const box = [el, ...parts].find((p) => softOf(p) && areaOf(p) > 0.4 * areaOf(el));
    const soft = box && softOf(box);
    if (!soft) continue;
    const names = [...el.classList].slice(0, 3).map((c) => `.${c}`);
    const element = el.tagName.toLowerCase() + (el.id ? `#${el.id}` : names.join(""));
    if (!found.has(element)) found.set(element, { element, shadow: soft.trim() });
  }
  return [...found.values()];
}
