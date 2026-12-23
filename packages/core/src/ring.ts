// The ring round an element: its focus outline, or one made of a `box-shadow`
// that is only spread. It is drawn outside of the element's box, where its shadow
// is darkest, and is there to be seen: so an element that has one is lit as if
// it were as large as its ring, and its shadow starts beyond. (Without WebGPU the
// browser draws the ring over the shadow by itself.)
import type { Slab } from "./slab.ts";

/** The browser's own (`outline-style: auto`) is drawn wider than it says, px. */
const AUTO = 2;
/** `<colour> 0px 0px 0px <spread>px`, unless it is `inset` or can't be seen. */
const SPREAD = /(rgba?\([^)]*\)|\w+\([^)]*\)) 0px 0px 0px ([\d.]+)px(?! inset)/g;

/** How far an element's ring reaches past its box, px; 0 for none. */
export function ringOf(
  s: Pick<CSSStyleDeclaration, "outlineStyle" | "outlineWidth" | "outlineOffset" | "boxShadow">,
): number {
  const px = (css: string) => Number.parseFloat(css) || 0;
  let ring = 0;
  if (s.outlineStyle !== "none")
    ring = Math.max(px(s.outlineWidth), s.outlineStyle === "auto" ? AUTO : 0) + px(s.outlineOffset);
  for (const [, color = "", spread = ""] of (s.boxShadow ?? "").matchAll(SPREAD))
    if (!/[,/] ?0\)$/.test(color) || !/a\(|\//.test(color)) ring = Math.max(ring, px(spread));
  return Math.max(ring, 0);
}

/** The slab with its ring, px on screen. */
export function withRing(slab: Slab, ring: number): void {
  if (!ring || slab.mask !== undefined || slab.sunk) return;
  slab.x -= ring;
  slab.y -= ring;
  slab.width += 2 * ring;
  slab.height += 2 * ring;
  // (A sharp corner has a sharp ring.)
  const round = (r: number) => (r > 0 ? r + ring : r);
  slab.radius = round(slab.radius);
  if (slab.radii) slab.radii = slab.radii.map(round) as unknown as NonNullable<Slab["radii"]>;
}

/** An element as it was last scanned: another object once its style may have changed. */
export interface Ringed {
  box: Element;
  zoom: number;
}

export interface Rings {
  /** Give an element's slab its ring. */
  ring(slab: Slab, of: Ringed): void;
}

/** `lit`: the selector of what is lit; `signal` ends it. */
export function createRings(lit: string, onDirty: () => void, signal: AbortSignal): Rings {
  const known = new WeakMap<Element, readonly [of: Ringed, ring: number]>();
  // The focus says nothing to the page's markup. The one that has it now, what
  // it is in (`:focus-within`) and what is beside it (a label drawn as a switch,
  // for an input that isn't seen) are asked again.
  const forget = (e: Event) => {
    const path = e.composedPath().filter((n) => n instanceof Element);
    for (const el of [...path, ...(path[1]?.querySelectorAll(lit) ?? [])]) known.delete(el);
    onDirty();
  };
  const options = { capture: true, passive: true, signal };
  for (const type of ["focusin", "focusout"]) document.addEventListener(type, forget, options);
  // (One that grows is as large as it gets once it has.)
  const onEnd = (e: TransitionEvent) => {
    if (/^(outline|box-shadow)/.test(e.propertyName)) forget(e);
  };
  document.addEventListener("transitionend", onEnd, options);
  return {
    ring(slab, of) {
      let mine = known.get(of.box);
      if (mine?.[0] !== of) {
        mine = [of, ringOf(getComputedStyle(of.box)) * of.zoom];
        known.set(of.box, mine);
      }
      withRing(slab, mine[1]);
    },
  };
}
