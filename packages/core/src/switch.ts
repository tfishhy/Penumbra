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

/** What each selector found: a control may come, or go, after its light. */
const wired = new Map<string, readonly Element[]>();
const listeners = new Set<() => void>();
const tell = () => {
  for (const listener of [...listeners]) listener();
};
let controls: MutationObserver | null = null;

const find = (by: string): Element[] => {
  try {
    return [...document.querySelectorAll(by)];
  } catch {
    return []; // not a selector: the light is on
  }
};

/** Starts watching, once for the page. */
const connect = () => {
  if (controls) return controls;
  // A web component changes after what is inside it has, which this hears of.
  const onChange = ({ target }: Event) => {
    tell();
    if (isComponent(target)) setTimeout(tell);
  };
  for (const type of ["input", "change", "toggle"]) document.addEventListener(type, onChange, true);
  // A form's reset changes its controls after the event.
  document.addEventListener("reset", () => setTimeout(tell), true);
  new MutationObserver(() => {
    for (const [by, was] of wired) {
      const is = find(by);
      if (is.length !== was.length || is.some((el, i) => el !== was[i])) return tell();
    }
  }).observe(document, { childList: true, subtree: true });
  controls = new MutationObserver(tell);
  return controls;
};

/** How far the controls `by` finds are turned up; several are wired in a row. */
export function levelBy(by: string): number {
  const found = find(by);
  wired.set(by, found);
  for (const control of found)
    connect().observe(control, {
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
  connect();
  return () => listeners.delete(listener);
}
