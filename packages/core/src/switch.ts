// Lights worked by a control of the page's own (`switch` on <penumbra-light>,
// data-light-switch): a checkbox, a toggle button, a <details>, a slider. The
// light names it with a selector and only watches it, so its state, its
// label and its keys stay the page's.
const isComponent = (el: unknown) => !!(el as Partial<Element> | null)?.localName?.includes("-");

/** How far a control is turned up, 0..1; 1 for an element that has no state. */
export function levelOf(control: Element): number {
  const { type, checked, open, value, min, max } = control as HTMLInputElement & {
    open?: boolean;
  };
  if (/^(checkbox|radio)$/.test(type)) return +checked;
  // A design system's own switch or slider (a web component): it has no
  // type, and says how it is in a property, most of them by these names.
  const own = isComponent(control);
  const on = checked ?? (control as { selected?: unknown }).selected;
  if (own && typeof on === "boolean") return +on;
  if (type === "range" || type === "number" || (own && typeof value === "number")) {
    // (Without min and max: 0 to 100, as the browser takes them.)
    const [from, to] = [Number(min || 0), Number(max || 100)];
    return Math.min(Math.max((Number(value) - from) / (to - from || 1), 0), 1);
  }
  for (const state of ["aria-pressed", "aria-checked", "aria-expanded"]) {
    const is = control.getAttribute(state);
    if (is !== null) return +(is === "true");
  }
  return typeof open === "boolean" ? +open : 1;
}

/** What each selector found, by where it was asked (matching). */
const wired = new Map<Node, Map<string, readonly Element[]>>();
const listeners = new Set<() => void>();
const tell = () => {
  for (const listener of [...listeners]) listener();
};

/** What a selector finds, for something at `from`: beside it in its shadow root, or on the page. */
export function matching(by: string, from: Node = document): Element[] {
  try {
    const home = from.getRootNode();
    const near = home instanceof ShadowRoot ? [...home.querySelectorAll(by)] : [];
    return near.length ? near : [...document.querySelectorAll(by)];
  } catch {
    return []; // not a selector: the light is on
  }
}

// A control may come, or go, after its light.
const onNodes = () => {
  for (const [home, asked] of wired) {
    if (!home.isConnected)
      wired.delete(home); // a component that has gone
    else
      for (const [by, was] of asked) {
        const is = matching(by, home);
        if (is.length !== was.length || is.some((el, i) => el !== was[i])) return tell();
      }
  }
};
// A web component changes after what is inside it has, which this hears of.
const onChange = ({ target }: Event) => {
  tell();
  if (isComponent(target)) setTimeout(tell);
};
const pages = new WeakSet<Node>();
/** Starts watching, once for the page, and for a shadow root: a change in one isn't heard outside. */
const connect = (page: Node) => {
  if (pages.has(page)) return;
  pages.add(page);
  for (const type of ["input", "change", "toggle"]) page.addEventListener(type, onChange, true);
  // A form's reset changes its controls after the event.
  page.addEventListener("reset", () => setTimeout(tell), true);
  new MutationObserver(onNodes).observe(page, { childList: true, subtree: true });
};
let controls: MutationObserver | null = null;

/** How far the controls `by` finds are turned up; several are wired in a row. */
export function levelBy(by: string, from: Node = document): number {
  const found = matching(by, from);
  const home = from.getRootNode();
  const asked = wired.get(home) ?? new Map<string, readonly Element[]>();
  wired.set(home, asked.set(by, found));
  if (home instanceof ShadowRoot) connect(home);
  controls ??= new MutationObserver(tell);
  for (const control of found)
    controls.observe(control, {
      attributeFilter: [
        "aria-pressed",
        "aria-checked",
        "aria-expanded",
        "open",
        "value",
        "checked",
        "selected",
      ],
    });
  return found.reduce((k, control) => k * levelOf(control), 1);
}

/** Calls `listener` when any control may have changed. Returns how to stop. */
export function onControls(listener: () => void): () => void {
  listeners.add(listener);
  connect(document);
  return () => listeners.delete(listener);
}
