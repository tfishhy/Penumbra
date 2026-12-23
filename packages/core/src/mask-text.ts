// Letters that cast shadows (roadmap 12.3): `data-depth-shape="text"`
// rasterises an element's own text, glyph by glyph, into an image of its
// box, for the alpha-shape atlas (mask.ts). Loaded only when a page has one.
//
// The rule from the brief still holds: the engine never reads the page's
// pixels. Each character is drawn again with the element's computed font at
// the place the browser laid it out (a Range around it gives its box), so
// wrapping, letter-spacing and alignment come out as on the page. Only
// alpha is used, so the colour doesn't matter.

/** Device px per CSS px the text is drawn at (the atlas slot is 128 px). */
const SCALE = 2;

/** An image of the element's text over its box (transparent elsewhere). */
export async function textImage(el: Element): Promise<ImageBitmap> {
  await document.fonts?.ready;
  const box = el.getBoundingClientRect();
  const canvas = new OffscreenCanvas(
    Math.max(1, Math.ceil(box.width * SCALE)),
    Math.max(1, Math.ceil(box.height * SCALE)),
  );
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("no 2d context");
  ctx.scale(SCALE, SCALE);
  ctx.textBaseline = "alphabetic";
  const range = document.createRange();
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const parent = node.parentElement;
    if (!parent) continue;
    const style = getComputedStyle(parent);
    if (style.visibility === "hidden") continue;
    ctx.font = style.font || `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    const text = node.textContent ?? "";
    for (let i = 0; i < text.length; i++) {
      const ch = text[i] ?? "";
      if (ch.trim() === "") continue;
      range.setStart(node, i);
      range.setEnd(node, i + 1);
      const r = range.getBoundingClientRect();
      if (r.width === 0) continue;
      // The glyph's box spans the font's ascent + descent: its baseline is
      // the descent above the box's bottom.
      const m = ctx.measureText(ch);
      const descent = m.fontBoundingBoxDescent ?? 0;
      ctx.fillText(ch, r.left - box.left, r.bottom - box.top - descent);
    }
  }
  return createImageBitmap(canvas);
}
