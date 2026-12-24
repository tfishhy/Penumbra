// The night on a dialog, without WebGPU. One that is open is in the browser's top
// layer, over everything on the page and so over the night's layer: it was as bright
// as by day. (With WebGPU a canvas of its own goes there: top-layer.ts.)
//
// An element gets there by being shown as a popover, over what is there already. So the
// night's layer once more, and the light that night adds, each in one: as large as the
// screen, and cut to the outlines of what is open. A manual popover closes nothing,
// takes no focus and doesn't answer to Escape. The shade beside a spotlight or a beam goes
// there the same way: a dialog was as bright as in the light. Loaded with css-covers.ts.

import type { Bar } from "./css-bars.ts";

const OPEN = ":is(:modal, :popover-open)[data-depth]";
const MARK = "data-penumbra-top";
/** A popover's own look, taken off, and what a page has for its own. */
const BARE =
  "all:initial;display:block;position:fixed;inset:0;width:auto;height:auto;overflow:hidden;pointer-events:none;";

/** What is open and lit, the last of it on top. */
const opened = (): HTMLElement[] => {
  try {
    return [...document.querySelectorAll<HTMLElement>(OPEN)];
  } catch {
    return []; // (a browser without popovers doesn't know the selector)
  }
};

const NAMES = ["tint", "night", "pool", "shade"];
/** The selector of a sheet's own box, for its rule. */
const topSheet = (name: string) => `[${MARK}="${name}"] > :first-child`;

/** `box`: where the fallback's layers go. */
export function createTopNight(
  box: HTMLElement,
  path: (b: Bar) => string,
  cornersIn: (el: Element, w: number, h: number) => readonly number[],
  anchorRule: (rule: string, place: string) => string,
) {
  let open: HTMLElement[] = [];
  let names: (readonly [name: string, blend: string])[] = [];
  /** Where the sheets' own boxes start, document px. */
  let from = { x: 0, y: 0 };
  const sheets = new Map<string, HTMLElement>();
  let over: readonly Element[] = [];
  const style = document.createElement("style");
  style.textContent = `[${MARK}]::backdrop { display: none !important; }`;
  let frame = 0;
  // What is open may be moved, sized, faded or taken away without a word to anyone.
  const follow = () => {
    if (!sheets.size) return;
    const now = opened();
    if (over.some((el) => !now.includes(el as HTMLElement))) {
      clear();
      return;
    }
    place();
    if (!frame && over.some((el) => el.getAnimations().some((a) => a.playState === "running")))
      frame = requestAnimationFrame(() => {
        frame = 0;
        follow();
      });
  };
  const sizes = new ResizeObserver(follow);
  const styles = new MutationObserver(follow);
  const EVENTS = ["scroll", "transitionrun", "transitionend", "animationstart", "animationend"];
  const listen = (on: "addEventListener" | "removeEventListener") => {
    for (const type of EVENTS) document[on](type, follow, { capture: true, passive: true });
    window[on]("resize", follow);
  };
  const clear = () => {
    for (const el of sheets.values()) el.remove();
    if (sheets.size) listen("removeEventListener");
    sheets.clear();
    sizes.disconnect();
    styles.disconnect();
    style.remove();
    cancelAnimationFrame(frame);
    frame = 0;
    over = [];
  };
  const place = () => {
    let shape = "";
    // (While it fades in, so does the night on it.)
    let shows = 1;
    for (const el of over as readonly HTMLElement[]) {
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height) continue;
      const w = el.offsetWidth || r.width;
      const k = r.width / w;
      const radii = cornersIn(el, w, r.height / k).map((v) => v * k);
      shape += path({ x: r.left, y: r.top, w: r.width, h: r.height, radii });
      shows = Math.min(shows, Number(getComputedStyle(el).opacity) || 0);
    }
    for (const [name, blend] of names) {
      const el = sheets.get(name);
      if (!el) continue;
      const css = `${BARE}clip-path:path("${shape || "M0 0"}");opacity:${shows};${blend}`;
      if (el.dataset.css !== css) el.style.cssText = el.dataset.css = css;
      const at = `left:${from.x - window.scrollX}px;top:${from.y - window.scrollY}px`;
      const own = el.firstElementChild as HTMLElement;
      if (own.dataset.css !== at) own.style.cssText = own.dataset.css = at;
    }
  };
  return {
    clear,
    /** The sheet of the light that is added, for colours that move. */
    get added() {
      return (sheets.get("tint")?.firstElementChild ?? null) as HTMLElement | null;
    },
    /**
     * The rules of the sheets for what is open now. `layers`: those of the page's added
     * light, of its night and of the shade beside a cone by day, for what of `bright` is in there; `area`: the layers' box in
     * the document.
     */
    rules<T extends { el: Element }>(
      bright: readonly T[],
      layers: (own: T[]) => readonly string[],
      multiplied: boolean,
      area: { x: number; y: number; w: number; h: number },
    ): string[] {
      open = opened();
      names = [];
      if (!open.length) return [];
      from = { x: area.x, y: area.y };
      const place = `position: absolute; width: ${area.w}px; height: ${area.h}px;`;
      const all = layers(bright.filter((r) => open.some((o) => o.contains(r.el))));
      return all.flatMap((rule, i) => {
        if (!rule) return [];
        const name = NAMES[i] ?? "";
        names.push([name, i === 1 && multiplied ? "mix-blend-mode:multiply;" : ""]);
        return anchorRule(rule, place).replace(
          /\[data-penumbra-(layer="\w+"|tint)\]/g,
          topSheet(name),
        );
      });
    },
    /** The sheets themselves, once their rules are written. */
    show(on: boolean) {
      if (!on || !open.length || !names.length || !("popover" in box) || !box.isConnected) {
        clear();
        return;
      }
      const same = over.length === open.length && open.every((el, i) => over[i] === el);
      if (!same || names.length !== sheets.size || names.some(([n]) => !sheets.has(n))) {
        clear();
        document.head.append(style);
        for (const [name] of names) {
          const el = document.createElement("div");
          el.setAttribute(MARK, name);
          el.append(document.createElement("div"));
          el.firstElementChild?.append(document.createElement("div")); // its fixed part
          el.popover = "manual";
          el.style.cssText = BARE;
          box.append(el);
          el.showPopover();
          sheets.set(name, el);
        }
        over = [...open];
        listen("addEventListener");
        for (const el of over) {
          sizes.observe(el);
          styles.observe(el, { attributeFilter: ["style", "class"] });
        }
      }
      follow();
    },
  };
}
