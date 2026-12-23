// Lighting over dialogs and popovers (roadmap 45.1). An open modal dialog or
// popover is in the browser's top layer, above every z-index, so above the
// lighting too: its shadow fell on the page, but its own face and the buttons
// on it stayed unlit. The engine's canvas can follow it there: an element
// becomes one of the top layer's by being shown as a popover, and the last to
// be shown is on top. A manual popover closes nothing, takes no focus and
// doesn't answer to Escape.

import { shadowRoots } from "./has-components.ts";
import type { Slab } from "./slab.ts";

const OPEN = ":is(:modal, :popover-open)";
const LIT = "[data-depth]";
/** A popover's own look, taken off (the browser gives it a border, a face, a place). */
const BARE = {
  margin: "0",
  padding: "0",
  border: "0",
  background: "none",
  right: "auto",
  bottom: "auto",
  maxWidth: "none",
  maxHeight: "none",
} satisfies Partial<CSSStyleDeclaration>;

/** An element over something taller on the page is put this many px above it. */
const ABOVE = 12;

export interface TopLayer {
  /**
   * Look at what is open now. Returns the slabs, with those of the dialogs
   * and popovers the lighting is above lifted over whatever they cover: in
   * the top layer nothing on the page can stick out through them, whatever
   * its data-depth.
   */
  read(slabs: readonly Slab[]): readonly Slab[];
  /** Whether the backdrop blurs the page (shadows drawn above it stay sharp). */
  readonly filtered: boolean;
  /** Put the lighting above what is open, or back in its place. */
  raise(el: HTMLElement | null): void;
  destroy(): void;
}

export function createTopLayer(): TopLayer {
  // The open ones with data-depth, in the order they were opened. Only they
  // are lit: on the face of one without, the page's own shadows would show.
  let open: HTMLElement[] = [];
  let changed = false;
  let filtered = false;
  let raised: HTMLElement | null = null;
  const lower = () => {
    raised?.removeAttribute("popover"); // hides it as a popover, too
    raised = null;
  };
  return {
    read(slabs) {
      for (const inner of shadowRoots) if (!inner.isConnected) shadowRoots.delete(inner);
      const now = [document, ...shadowRoots]
        .flatMap((page) => [...page.querySelectorAll<HTMLElement>(OPEN)])
        .filter((el) => el !== raised);
      const lit = now.filter((el) => el.matches(LIT) || hostOf(el)?.matches(LIT));
      const fresh = lit.filter((el) => !open.includes(el));
      if (fresh.length > 0) changed = true;
      open = [...open.filter((el) => lit.includes(el)), ...fresh];
      // One opened over an unlit one can't have the lighting without it. (An
      // unlit one that opens later is above the lighting: nothing to do.)
      if (fresh.length > 0 && now.length > lit.length) open = [];
      if (open.length === 0) return slabs;
      filtered = open.some(
        (el) => (getComputedStyle(el, "::backdrop").backdropFilter || "none") !== "none",
      );
      return filtered ? slabs : liftOver(slabs, open.map(partsOf));
    },
    get filtered() {
      return filtered;
    },
    raise(el) {
      const next = open.length > 0 && el?.isConnected && "popover" in el ? el : null;
      if (next === raised && !changed) return;
      changed = false;
      lower();
      if (!next) return;
      raised = next;
      Object.assign(next.style, BARE);
      next.popover = "manual";
      next.showPopover();
    },
    destroy: lower,
  };
}

/** The web component whose dialog this is, in its shadow root. */
const hostOf = (el: Element) => (el.getRootNode() as Partial<ShadowRoot>).host;

/** The boxes of an open element (first) and of what is lit in it, viewport px. */
const partsOf = (el: HTMLElement): DOMRect[] => {
  const host = hostOf(el);
  // (A component is lit as one of the boxes in its dialog: all of them.)
  const parts = host ? [...el.querySelectorAll("*"), ...host.querySelectorAll(LIT)] : [];
  return [el, ...el.querySelectorAll(LIT), ...parts].map((e) => e.getBoundingClientRect());
};

type Rect = Pick<DOMRect, "left" | "top" | "width" | "height">;

/**
 * `slabs` with each open element's (fixed, and found by their middles, which
 * a rotation leaves alone) lifted together until the lowest of them is over
 * the highest of the others beneath it. `opened`: lowest in the layer first.
 */
export function liftOver(
  slabs: readonly Slab[],
  opened: readonly (readonly Rect[])[],
  scroll = { x: window.scrollX, y: window.scrollY },
): readonly Slab[] {
  const out = [...slabs];
  // Whose each slab is: the last opened (a popover can be inside a dialog).
  // (One that a list cuts is found by all of it. The list's own box in there, which
  // is clear, isn't anyone's: clip.ts.)
  const owner = slabs.map((part) => {
    const s = { ...part, ...part.whole };
    const has = (r: Rect) =>
      Math.abs(r.left + r.width / 2 - s.x - s.width / 2) < 0.5 &&
      Math.abs(r.top + r.height / 2 - s.y - s.height / 2) < 0.5;
    return s.fixed && s.opacity !== 0
      ? opened.map((parts) => parts.some(has)).lastIndexOf(true)
      : -1;
  });
  opened.forEach(([box], n) => {
    if (!box) return;
    let lowest = Number.POSITIVE_INFINITY;
    let highest = Number.NEGATIVE_INFINITY;
    out.forEach((s, i) => {
      const x = s.x - (s.fixed ? 0 : scroll.x);
      const y = s.y - (s.fixed ? 0 : scroll.y);
      if (owner[i] === n) lowest = Math.min(lowest, s.z);
      else if (
        (owner[i] as number) < n &&
        x < box.left + box.width &&
        x + s.width > box.left &&
        y < box.top + box.height &&
        y + s.height > box.top
      )
        highest = Math.max(highest, s.z);
    });
    const lift = highest + ABOVE - lowest;
    if (lift > 0 && Number.isFinite(lift))
      out.forEach((s, i) => {
        if (owner[i] === n) out[i] = { ...s, z: s.z + lift };
      });
  });
  return out;
}
