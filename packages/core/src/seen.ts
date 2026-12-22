/**
 * Calls `run` once, when `el` is properly on screen: half of it, or half the
 * screen full of it. Not a margin inside the screen's edges: what stands at
 * the very top or end of a page never gets past one. The browser watches,
 * off the page's thread, so a scroll does no work for it. Returns how to
 * stop watching, or null where the browser can't: then it counts as seen.
 */
export function whenSeen(el: Element, run: () => void): (() => void) | null {
  if (typeof IntersectionObserver === "undefined") return null;
  const watch = new IntersectionObserver(
    (entries) => {
      const seen = entries.some(
        ({ isIntersecting, intersectionRatio, intersectionRect, rootBounds }) =>
          isIntersecting &&
          (intersectionRatio >= 0.5 ||
            intersectionRect.height >= 0.5 * (rootBounds?.height ?? Number.POSITIVE_INFINITY)),
      );
      if (!seen) return;
      watch.disconnect();
      run();
    },
    // Often enough that something many screens tall is noticed too.
    { threshold: Array.from({ length: 41 }, (_, i) => i / 40) },
  );
  watch.observe(el);
  return () => watch.disconnect();
}
