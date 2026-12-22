// Web components: elements with a shadow root of their own (a design
// system's cards and buttons, a page built with Lit or Ionic). Two things
// differ there. What is drawn as the element is often a box inside it: the
// element itself has no colour and no corners. And what is marked inside a
// shadow root is found by no selector from outside. Loaded with the page's
// first custom element.
import { hasComponents, shadowRoots } from "./has-components.ts";
import { parseColor } from "./material.ts";

/** Elements looked at for the box a component draws itself as. */
const MAX_PARTS = 60;

/** What changes which elements are found, and in which order. */
const STRUCTURE: MutationObserverInit = {
  subtree: true,
  childList: true,
  attributeFilter: ["data-depth", "data-light", "data-backlight", "data-light-hover", "slot"],
};

/** The element above this one on screen: a slot's, for what a component is given to show. */
const up = (el: Element): Element | null =>
  el.assignedSlot ?? el.parentElement ?? (el.getRootNode() as Partial<ShadowRoot>).host ?? null;

/** What is directly in an element on screen. */
const inside = (el: Element): Iterable<Element> => {
  if (el.shadowRoot) return el.shadowRoot.children;
  const given = el instanceof HTMLSlotElement ? el.assignedElements() : [];
  return given.length ? given : el.children;
};

/** Whether an element draws a box: a colour, a picture or a border. */
const drawsBox = (s: CSSStyleDeclaration) =>
  !!parseColor(s.backgroundColor, 0.49) ||
  s.backgroundImage !== "none" ||
  (Number.parseFloat(s.borderTopWidth) > 0 &&
    s.borderTopStyle !== "none" &&
    !!parseColor(s.borderTopColor));

/** How high above its component a list that opens out of it is, px: over a card or two. */
const POPPED = "14";

/**
 * The box a component is drawn as: itself, or the largest in its shadow root.
 * `onPopped` is told what is drawn beside the component, as a select's list.
 */
export function boxOf(el: HTMLElement, onPopped?: (part: HTMLElement) => void): HTMLElement {
  if (!el.shadowRoot || drawsBox(getComputedStyle(el))) return el;
  const own = el.getBoundingClientRect();
  let box = el;
  let size = 0;
  let seen = 0;
  const look = (parts: Iterable<Element>) => {
    for (const part of parts) {
      // (What it is given to show, in its slots, is the page's.)
      if (!(part instanceof HTMLElement) || part instanceof HTMLSlotElement) continue;
      if (++seen > MAX_PARTS) return;
      const style = getComputedStyle(part);
      if (style.display === "none" || style.visibility === "hidden") continue;
      // (A dialog's panel fades in: not to be seen yet, but it will be.)
      if (+style.opacity < 0.02 && !part.getAnimations().length) continue;
      // (Some paint it with a ::before that fills them.)
      const before = () => getComputedStyle(part, "::before");
      if (drawsBox(style) || (before().content !== "none" && drawsBox(before()))) {
        const { left, top, width, height } = part.getBoundingClientRect();
        // Its middle outside of the component: opened out of it, over the page.
        const [x, y] = [left + width / 2, top + height / 2];
        if (
          own.width * own.height > 0 &&
          width * height > 0 &&
          (x < own.left || x > own.right || y < own.top || y > own.bottom)
        ) {
          onPopped?.(part);
          continue;
        }
        // As large as the screen: what dims the page behind a dialog.
        const whole = width >= innerWidth && height >= innerHeight;
        if (!whole && width * height > size + 1) {
          box = part;
          size = width * height;
        }
      }
      // (What a component in here is given to show is still this one's.)
      if (part.shadowRoot) look(part.shadowRoot.children);
      look(part.children);
    }
  };
  look(el.shadowRoot.children);
  return box;
}

export interface Components {
  /** The elements that match, in the order they are in on screen. */
  find(selector: string): HTMLElement[];
  /** The shadow roots it looked in. */
  readonly roots: ReadonlySet<ShadowRoot>;
  /** The nearest element above that matches. */
  above(el: Element, selector: string): HTMLElement | null;
  up(el: Element): Element | null;
  /** Whether `el` is in `outer`, or in a component that is. */
  within(outer: Node, el: Element): boolean;
  /** Whether a change of this node can change an element `find` found. */
  matters(node: Node): boolean;
  boxOf(el: HTMLElement): HTMLElement;
  /** Go over the page again at the next `find`. */
  forget(): void;
  destroy(): void;
}

/**
 * `onRoot` is told each shadow root once, as it is found; `reread` each
 * element `find` found whose component has changed inside, or null when
 * there are more components to look in.
 */
export function createComponents(
  root: Element,
  onRoot: (root: ShadowRoot) => void,
  reread: (el: Element | null) => void,
): Components {
  const entered = new WeakSet<ShadowRoot>();
  const roots = new Set<ShadowRoot>();
  const watched = new WeakSet<Element>();
  const awaited = new Set<string>();
  let stopped = false;
  /** All that is above an element that was found, and the element. */
  const holding = new Set<Node>();
  // What was found, until something is put in, taken out or marked: going
  // over a page of 300 components took 10 ms, at every change of a style.
  const lists = new Map<string, HTMLElement[]>();
  const structure = new MutationObserver(() => lists.clear());
  /** What was marked in there by us. */
  const popped = new Set<HTMLElement>();
  /** What each component was last drawn as. */
  const drawn = new WeakMap<Element, Element>();
  /** Components without a shadow root: some get theirs later, and nothing says so. */
  let bare: Element[] = [];
  structure.observe(root, STRUCTURE);

  // A component that changes: what it is drawn as may be another box, or
  // have other corners (its size and shape are often attributes).
  const changes = new MutationObserver((records) => {
    const hosts = new Set<Element>();
    for (const { target, attributeName } of records) {
      // (The engine writes to its style itself, in the fallback.)
      const inner = target.getRootNode() as Partial<ShadowRoot>;
      if (watched.has(target as Element)) {
        if (attributeName !== "style" && attributeName !== "data-penumbra-host")
          hosts.add(target as Element);
      } else if (inner.host) hosts.add(inner.host);
    }
    for (const host of hosts) reread(host);
  });
  const watch = (el: Element) => {
    if (!el.shadowRoot || watched.has(el)) return;
    watched.add(el);
    changes.observe(el, { attributes: true });
    changes.observe(el.shadowRoot, {
      subtree: true,
      childList: true,
      attributeFilter: ["class", "style", "hidden", "part"],
    });
  };

  return {
    roots,
    find(selector) {
      if (structure.takeRecords().length || bare.some((el) => el.shadowRoot)) lists.clear();
      const known = lists.get(selector);
      if (known) return known;
      const found: HTMLElement[] = [];
      const enter = (inner: ShadowRoot) => {
        roots.add(inner);
        shadowRoots.add(inner);
        if (entered.has(inner)) return;
        entered.add(inner);
        structure.observe(inner, STRUCTURE);
        onRoot(inner);
      };
      const look = (el: Element) => {
        if (el.matches(selector)) {
          found.push(el as HTMLElement);
          watch(el);
        }
        const { shadowRoot, localName } = el;
        if (shadowRoot) enter(shadowRoot);
        else if (localName.includes("-")) bare.push(el);
        // One whose code isn't here yet: it is another box from then on.
        if (localName.includes("-") && !awaited.has(localName) && el.matches(":not(:defined)")) {
          awaited.add(localName);
          void customElements.whenDefined(localName).then(() => {
            if (stopped) return;
            const found = [...lists.values()].flat();
            lists.clear();
            for (const el of found) if (el.localName === localName) reread(el);
            reread(null);
          });
        }
        for (const child of inside(el)) look(child);
      };
      if (!lists.size) holding.clear();
      bare = [];
      roots.clear();
      const home = root.getRootNode(); // the scene may be in one itself
      if (home instanceof ShadowRoot) enter(home);
      look(root);
      for (const el of found)
        for (let a: Element | null = el; a && !holding.has(a); a = up(a)) holding.add(a);
      lists.set(selector, found);
      return found;
    },
    above(el, selector) {
      let a = up(el);
      while (a && !a.matches(selector)) a = up(a);
      return a as HTMLElement | null;
    },
    up,
    within(outer, el) {
      // What changes in its shadow root may change the box it is drawn as.
      for (let a: Node | undefined = outer; a; ) {
        a = (a.getRootNode() as Partial<ShadowRoot>).host;
        if (a === el) return true;
      }
      if (outer.getRootNode() === document) {
        // Out of its shadow roots one by one: a parent at a time took longer
        // than reading the page.
        for (let a: Node | undefined = el; a; a = (a.getRootNode() as Partial<ShadowRoot>).host)
          if (outer.contains(a)) return true;
        return false;
      }
      // (In a shadow root, what is slotted there is in it too.)
      for (let a: Element | null = el; a; a = up(a)) if (a === outer) return true;
      return false;
    },
    matters(node) {
      if (holding.has(node) || hasComponents(node)) return true;
      const { host } = node.getRootNode() as Partial<ShadowRoot>;
      return !!host && holding.has(host) && node.contains(drawn.get(host) ?? null);
    },
    boxOf(el) {
      const box = boxOf(el, (part) => {
        // Marked as the page would, if it could: lit from then on, while it shows.
        if (part.dataset.depth !== undefined) return;
        part.dataset.depth = POPPED;
        popped.add(part);
      });
      drawn.set(el, box);
      return box;
    },
    forget: () => lists.clear(),
    destroy() {
      stopped = true;
      changes.disconnect();
      structure.disconnect();
      for (const part of popped) delete part.dataset.depth;
    },
  };
}

/**
 * The fallback's stylesheet where the page's own doesn't reach: in the
 * shadow roots, for what is marked there and for the boxes components are
 * drawn as. A component keeps its rules and hands its shadow to that box, in
 * a property it inherits. It goes over a shadow of the component's own: the
 * page has asked for this one, and can't edit that.
 */
export function createComponentStyles() {
  const HOST = "data-penumbra-host";
  const PART = "data-penumbra-part";
  const sheet = new CSSStyleSheet();
  const adopted = new Set<ShadowRoot>();
  let marked = new Map<HTMLElement, HTMLElement>();
  const unmark = (el: HTMLElement, box: HTMLElement) => {
    el.removeAttribute(HOST);
    box.removeAttribute(PART);
  };
  return {
    /** The root's sheet with the rules for components, the same for the page and inside. */
    write(css: string): string {
      const text = css.replace(
        /\}\s*$/,
        `:where([${HOST}]) { box-shadow: none; } :where([${PART}]) { box-shadow: var(--penumbra-part) !important; } }`,
      );
      // The list each rule draws, for a box inside to draw instead.
      const handed = text.replace(
        /box-shadow: (?!none|var\(--penumbra-part)([^;}]+);/g,
        "$& --penumbra-part: $1;",
      );
      sheet.replaceSync(handed);
      return handed;
    },
    adopt(inner: ShadowRoot) {
      if (adopted.has(inner)) return;
      adopted.add(inner);
      inner.adoptedStyleSheets = [sheet, ...inner.adoptedStyleSheets];
    },
    /** Which box each component is drawn as. */
    mark(boxes: Map<HTMLElement, HTMLElement>) {
      for (const [el, box] of marked) if (boxes.get(el) !== box) unmark(el, box);
      for (const [el, box] of boxes) {
        if (marked.get(el) === box && box.hasAttribute(PART)) continue;
        el.setAttribute(HOST, "");
        box.setAttribute(PART, "");
      }
      marked = boxes;
    },
    destroy() {
      for (const [el, box] of marked) unmark(el, box);
      for (const inner of adopted)
        inner.adoptedStyleSheets = inner.adoptedStyleSheets.filter((s) => s !== sheet);
    },
  };
}
