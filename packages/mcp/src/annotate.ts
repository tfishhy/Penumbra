export {
  AUTO_INTERACTION,
  DEPTH_RANGE,
  FIELD_TAGS,
  TEXT_TAGS,
} from "../../core/src/design-ladder.ts";

/**
 * Heights by role, for pages that don't mark up depth yet: the same ladder
 * the penumbra-depth skill uses (packages/skill), so a preview shows what
 * the skill would do. Later rules win where an element matches several.
 * An element that already has data-depth keeps it.
 */
export const AUTO_DEPTH: readonly (readonly [selector: string, z: number])[] = [
  ["header, nav, aside", 2],
  ["article, [class*='card' i], [class*='panel' i], [class*='tile' i]", 8],
  ["button, [role='button'], input[type='submit'], a[class*='btn' i], a[class*='button' i]", 4],
  [
    "[class*='popover' i], [class*='dropdown' i], [class*='menu' i][role='menu'], [role='tooltip']",
    16,
  ],
  ["[class*='toast' i], [role='status'][class*='toast' i]", 16],
  ["dialog, [role='dialog'], [class*='modal' i]", 24],
];

/** The rules to apply: the caller's, else the defaults if the page has no depth yet. */
export function depthRules(
  custom: Record<string, number> | undefined,
): (readonly [string, number])[] {
  if (custom && Object.keys(custom).length > 0) return Object.entries(custom);
  return AUTO_DEPTH.map(([s, z]) => [s, z] as const);
}

/**
 * Runs in the page: sets data-depth on the elements each rule selects
 * (unless they have it already). With the default rules, a page that
 * already uses data-depth anywhere is left alone. Returns how many
 * elements it marked. Self-contained: Playwright serialises it.
 */
export function annotate(input: {
  rules: (readonly [string, number])[];
  onlyIfBare: boolean;
}): number {
  if (input.onlyIfBare && document.querySelector("[data-depth]")) return 0;
  const set = new Map<Element, number>();
  for (const [selector, z] of input.rules) {
    let found: NodeListOf<Element>;
    try {
      found = document.querySelectorAll(selector);
    } catch {
      continue; // an invalid selector from the caller: skip it
    }
    for (const el of found) {
      if (el.hasAttribute("data-depth")) continue;
      // Invisible or tiny elements cast nothing worth showing.
      const r = el.getBoundingClientRect();
      if (r.width < 8 || r.height < 8) continue;
      set.set(el, z);
    }
  }
  for (const [el, z] of set) el.setAttribute("data-depth", String(z));
  return set.size;
}

// For the browserless tools (annotate_depth, lint_depth): more of the
// penumbra-depth skill's guidance, as data.

/**
 * Materials that are obvious from the role alone (the skill's "Materials by
 * role"): overlays over content are frosted. Everything else keeps the
 * default, matte, which is right for most surfaces; a button's material is a
 * design choice (plastic or gloss), so it is left to the author.
 */
export const AUTO_MATERIAL: Readonly<Record<number, string>> = {
  16: "frosted", // popovers, dropdowns, menus, toasts
  24: "frosted", // dialogs, modals
};
