// What an element that clips (`overflow`) shows, in px of the screen: for both
// renderers (clip.ts, css-renderer.ts).
import { zoomOf } from "./anchor.ts";

/**
 * How much larger an element is on the screen than its own px, across and down:
 * CSS `zoom`, and a `scale()` of it or of what it is in. `r` is its box on the
 * screen. (Not from the box alone: an offsetWidth is a whole number, and half a
 * px of it would move the edges of a wide list. Nor for a turned one, whose box
 * is the upright one around it.)
 */
export function scaleOf(el: Element, r: { width: number; height: number }): [number, number] {
  const zoom = zoomOf(el);
  const { offsetWidth: w = 0, offsetHeight: h = 0 } = el as Partial<HTMLElement>;
  const by = (size: number, own: number) =>
    own && Math.abs(size - own * zoom) > Math.max(1, zoom) ? size / own : zoom;
  return [by(r.width, w), by(r.height, h)];
}

/**
 * Its sides in px of the screen: left, top, right, bottom, inside of its
 * borders and scrollbars. Null for an inline one, which doesn't clip.
 */
export function insideOf(
  el: Element,
  r: { left: number; top: number; width: number; height: number },
): [number, number, number, number] | null {
  const { clientLeft, clientTop, clientWidth, clientHeight } = el;
  if (!clientWidth && !clientHeight) return null;
  const [kx, ky] = scaleOf(el, r);
  const [x, y] = [r.left + clientLeft * kx, r.top + clientTop * ky];
  return [x, y, x + clientWidth * kx, y + clientHeight * ky];
}
