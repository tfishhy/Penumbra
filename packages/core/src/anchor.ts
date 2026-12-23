/**
 * A box as large as the document, for layers that must scroll with the page
 * (roadmap 21.1, 25.1). A browser scrolls the page on its own thread (iOS
 * Safari above all, desktop Chrome too) and the page's frames follow a
 * frame or two later. A `position: fixed` layer whose content is drawn for
 * document positions stays put meanwhile, so its shadows and pools slide
 * off their elements and snap back at the next frame. A layer placed in
 * this box (absolutely, at the scroll offset) scrolls with the page between
 * frames instead; each frame moves it and redraws it together.
 *
 * The box sits in <html>, after <body> (a positioned body doesn't move it),
 * and clips with `overflow: hidden`, so a layer reaching past the page's
 * end never makes the page scrollable further. Its size is the document's
 * measured without it, re-measured when the page resizes and whenever a
 * view reaches past it (`fit`). It has no z-index and no transform: it
 * makes no stacking context, so each layer's own z-index (and a
 * `mix-blend-mode`) works against the page itself.
 */
export interface DocumentAnchor {
  /** The box; layers go in it. */
  readonly box: HTMLDivElement;
  /**
   * Where the box starts, document px: 0, or on a page read right to left,
   * which overflows to the left, how far left it reaches (negative). Layers
   * are placed from there.
   */
  readonly left: number;
  /** The document's height as last measured, CSS px. */
  readonly height: number;
  /** Put the box in the document and start measuring. */
  mount(): void;
  /** Re-measure if a rectangle (document px) reaches past the box. */
  fit(left: number, right: number, bottom: number): void;
  /** Stop measuring and remove the box (and its layers). */
  destroy(): void;
}

/**
 * How much CSS `zoom` enlarges an element, its ancestors' included. A box is
 * measured in screen px whatever the zoom, but its styles are not: the
 * engine's own layers cancel it, and a page's radii are multiplied by it.
 */
export const zoomOf = (el: Element | null): number =>
  (el as { currentCSSZoom?: number } | null)?.currentCSSZoom || 1;

export function createDocumentAnchor(): DocumentAnchor {
  const html = document.documentElement;
  const box = document.createElement("div");
  box.setAttribute("aria-hidden", "true");
  Object.assign(box.style, {
    all: "initial", // a page's `div { background: … }` isn't meant for this one
    position: "absolute",
    top: "0",
    left: "0",
    width: "0",
    height: "0",
    overflow: "hidden",
    pointerEvents: "none",
  } satisfies Partial<CSSStyleDeclaration>);
  let left = 0;
  let docW = 0;
  let docH = 0;
  const measure = () => {
    box.style.width = "0";
    box.style.height = "0";
    box.style.left = "0";
    box.style.zoom = String(1 / zoomOf(html));
    docW = Math.max(html.scrollWidth, html.clientWidth);
    docH = Math.max(html.scrollHeight, html.clientHeight);
    // The body's direction is the page's (CSS Writing Modes, 8).
    const rtl = getComputedStyle(document.body ?? html).direction === "rtl";
    left = rtl ? html.clientWidth - docW : 0;
    box.style.left = `${left}px`;
    box.style.width = `${docW}px`;
    box.style.height = `${docH}px`;
  };
  const resizes = new ResizeObserver(() => measure());
  const onResize = () => measure();
  return {
    box,
    get left() {
      return left;
    },
    get height() {
      return docH;
    },
    mount() {
      html.append(box);
      measure();
      resizes.observe(html);
      if (document.body) resizes.observe(document.body);
      window.addEventListener("resize", onResize);
    },
    fit(from, right, bottom) {
      // The page grew without a resize we saw (content outside <body>'s
      // box, say): measure again before drawing past the box.
      if (from < left || right > left + docW || bottom > docH) measure();
    },
    destroy() {
      resizes.disconnect();
      window.removeEventListener("resize", onResize);
      box.remove();
    },
  };
}
