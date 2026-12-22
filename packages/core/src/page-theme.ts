// `theme: "page"`: whether the page is dark now, by its own background, so a
// page with a theme switch of its own needs no call to setTheme. Loaded with
// the first scene that asks.
import { parseColor } from "./material.ts";
import type { Theme } from "./theme.ts";

export interface PageTheme {
  readonly current: Theme;
  stop(): void;
}

/** Between the two: a grey this bright still carries shadows well. */
const DARK = 0.35;

function read(): Theme {
  const html = document.documentElement;
  const back = (el: Element | null) => el && parseColor(getComputedStyle(el).backgroundColor, 0.49);
  const c = back(document.body) ?? back(html);
  if (c) return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2] < DARK ? "dark" : "light";
  // No background: the browser's own, which `color-scheme` makes dark.
  const scheme = getComputedStyle(html).colorScheme;
  if (!/dark/.test(scheme)) return "light";
  return !/light/.test(scheme) || matchMedia("(prefers-color-scheme: dark)").matches
    ? "dark"
    : "light";
}

export function watchPage(onChange: () => void): PageTheme {
  let current = read();
  const check = () => {
    const next = read();
    if (next === current) return;
    current = next;
    onChange();
  };
  const pages = [document.documentElement, document.body];
  const watch = new MutationObserver(check);
  for (const el of pages) watch.observe(el, { attributes: true });
  // The colour may take a transition to get there; a stylesheet may arrive late.
  const onEvent = ({ target }: Event) => {
    if (target instanceof HTMLLinkElement || pages.includes(target as HTMLElement)) check();
  };
  const events = ["transitionend", "load"];
  for (const type of events) document.addEventListener(type, onEvent, true);
  // Colours tied to the scroll (animation-timeline) say nothing as they change.
  let later: ReturnType<typeof setTimeout> | undefined;
  const onScroll = () => {
    later ??= setTimeout(() => {
      later = undefined;
      check();
    }, 100);
  };
  addEventListener("scroll", onScroll, { passive: true });
  const system = matchMedia("(prefers-color-scheme: dark)");
  system.addEventListener("change", check);
  return {
    get current() {
      return current;
    },
    stop() {
      watch.disconnect();
      for (const type of events) document.removeEventListener(type, onEvent, true);
      system.removeEventListener("change", check);
      removeEventListener("scroll", onScroll);
      clearTimeout(later);
    },
  };
}
