// Letters that cast shadows (roadmap 12.3): `data-depth-shape="text"`
// rasterises an element's own text, word by word, into an image of its
// box, for the alpha-shape atlas (mask.ts). Loaded only when a page has one.
//
// The rule from the brief still holds: the engine never reads the page's
// pixels. Each word is drawn again with the element's computed font at
// the place the browser laid it out (a Range around it gives its box), so
// wrapping, letter-spacing and alignment come out as on the page. Only
// alpha is used, so the colour doesn't matter.

import { matrixOf } from "./frame.ts";

/** Device px per CSS px the text is drawn at (the atlas slot is 128 px). */
const SCALE = 2;

/** How an element is turned and scaled, by itself and by all that it is in. */
function turnOf(el: Element): DOMMatrix | null {
  let m = matrixOf(getComputedStyle(el));
  for (let a = el.parentElement; a; a = a.parentElement) {
    const turn = matrixOf(getComputedStyle(a), true);
    if (turn) m = m ? turn.multiply(m) : turn;
  }
  return m;
}

/** Scripts whose signs stand upright in a line that runs down the page. */
const UPRIGHT =
  /[\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}\p{sc=Hangul}\u3000-\u303f\uff00-\uff60]/u;

/** A run of a text node, and where it begins: what is drawn in one go. */
export interface Piece {
  text: string;
  start: number;
}

/** The signs of a text as they are read: an emoji of five code points is one. */
export function signsOf(text: string, start = 0): Piece[] {
  if (typeof Intl.Segmenter !== "function") {
    let at = start;
    return [...text].map((sign) => {
      const piece = { text: sign, start: at };
      at += sign.length;
      return piece;
    });
  }
  const signs = new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(text);
  return [...signs].map((s) => ({ text: s.segment, start: start + s.index }));
}

/** Its words, none of the space between them. */
export const wordsOf = (text: string): Piece[] =>
  [...text.matchAll(/\S+/g)].map((m) => ({ text: m[0], start: m.index }));

/** `text-transform`, for a word or a part of one (`first`: the word's first). */
export function casedAs(text: string, transform: string, first: boolean, lang?: string): string {
  if (transform.includes("uppercase")) return text.toLocaleUpperCase(lang || undefined);
  if (transform.includes("lowercase")) return text.toLocaleLowerCase(lang || undefined);
  if (!transform.includes("capitalize") || !first) return text;
  // (Its first letter: past a quotation mark.)
  return text.replace(/\p{L}\p{M}*/u, (letter) => letter.toLocaleUpperCase(lang || undefined));
}

/** An image of the element's text over its box (transparent elsewhere). */
export async function textImage(el: Element): Promise<ImageBitmap> {
  await document.fonts?.ready;
  const box = el.getBoundingClientRect();
  // The image is turned with its element (Slab.rotation), so the letters are
  // drawn upright. What the browser measures of turned ones are the upright
  // boxes around them, whose middles are the words' own: those are taken
  // back to where they are in the element before it is turned.
  const m = turnOf(el);
  const det = m ? m.a * m.d - m.b * m.c : 0;
  const turned = m && Math.abs(det) > 1e-6 && el instanceof HTMLElement ? m : null;
  const size = turned
    ? { width: (el as HTMLElement).offsetWidth, height: (el as HTMLElement).offsetHeight }
    : box;
  const canvas = new OffscreenCanvas(
    Math.max(1, Math.ceil(size.width * SCALE)),
    Math.max(1, Math.ceil(size.height * SCALE)),
  );
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("no 2d context");
  ctx.scale(SCALE, SCALE);
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "left";
  ctx.lineJoin = "round";
  const range = document.createRange();
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const parent = node.parentElement;
    if (!parent) continue;
    const style = getComputedStyle(parent);
    if (style.visibility === "hidden") continue;
    ctx.font = style.font || `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    // (Not every browser has these: there the letters are as good as without.)
    ctx.letterSpacing = style.letterSpacing === "normal" ? "0px" : style.letterSpacing;
    ctx.fontKerning = style.fontKerning as CanvasFontKerning;
    ctx.fontVariantCaps = style.fontVariantCaps as CanvasFontVariantCaps;
    ctx.direction = style.direction as CanvasDirection;
    // Letters that are only an outline; not those that are cut out of a gradient.
    const stroke = Number.parseFloat(style.webkitTextStrokeWidth) || 0;
    ctx.lineWidth = stroke;
    const hollow =
      stroke > 0 &&
      /^(transparent|rgba\(.*, 0\))$/.test(style.webkitTextFillColor || style.color) &&
      !/text/.test(style.backgroundClip);
    const down = /^(vertical|sideways)/.test(style.writingMode);
    const upright = (text: string) =>
      style.textOrientation === "upright" ||
      (style.textOrientation === "mixed" && UPRIGHT.test(text));
    const quarter = style.writingMode === "sideways-lr" ? -Math.PI / 2 : Math.PI / 2;
    const lang = parent.closest<HTMLElement>("[lang]")?.lang;

    /** Where a piece is, if it is all on one line. */
    const placeOf = ({ text, start }: Piece) => {
      range.setStart(node, start);
      range.setEnd(node, start + text.length);
      const rects = [...range.getClientRects()].filter((r) => r.width > 0 && r.height > 0);
      const [r] = rects;
      const same = (o: DOMRect) => r && Math.abs(o.top - r.top) + Math.abs(o.left - r.left) < 1;
      return r && rects.every(same) ? r : null;
    };
    const draw = (piece: Piece, r: DOMRect, first: boolean) => {
      const text = casedAs(piece.text, style.textTransform, first, lang);
      // Around the middle of its box, which spans the font's ascent and
      // descent: its baseline is half their difference below that.
      let x = r.left + r.width / 2 - box.left;
      let y = r.top + r.height / 2 - box.top;
      if (turned) {
        const [dx, dy] = [x - box.width / 2, y - box.height / 2];
        x = size.width / 2 + (turned.d * dx - turned.c * dy) / det;
        y = size.height / 2 + (turned.a * dy - turned.b * dx) / det;
      }
      const glyph = ctx.measureText(text);
      const base = ((glyph.fontBoundingBoxAscent ?? 0) - (glyph.fontBoundingBoxDescent ?? 0)) / 2;
      ctx.save();
      ctx.translate(x, y);
      if (down && !upright(text)) ctx.rotate(quarter);
      if (!hollow) ctx.fillText(text, -glyph.width / 2, base);
      if (stroke > 0) ctx.strokeText(text, -glyph.width / 2, base);
      ctx.restore();
    };
    // Word by word, so that the letters of a word join and lean on each other
    // as they do on the page (Arabic, ligatures, kerning). One that is broken
    // over two lines, or has signs that stand upright, sign by sign.
    for (const word of wordsOf(node.textContent ?? "")) {
      const place = down && UPRIGHT.test(word.text) ? null : placeOf(word);
      if (place && !(down && style.textOrientation === "upright")) {
        draw(word, place, true);
        continue;
      }
      for (const [i, sign] of signsOf(word.text, word.start).entries()) {
        const at = placeOf(sign);
        if (at) draw(sign, at, i === 0);
      }
    }
  }
  // An icon font: no text of its own, but a sign put before it by CSS. Where
  // that is can't be asked; the element is as large as it, as a rule.
  if (!(el.textContent ?? "").trim()) {
    const style = getComputedStyle(el, "::before");
    const [, sign] = /^["'](.+?)["']/.exec(style.content) ?? [];
    if (sign) {
      ctx.font = style.font || `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
      ctx.letterSpacing = "0px";
      const glyph = ctx.measureText(sign);
      const base = ((glyph.fontBoundingBoxAscent ?? 0) - (glyph.fontBoundingBoxDescent ?? 0)) / 2;
      ctx.fillText(sign, (size.width - glyph.width) / 2, size.height / 2 + base);
    }
  }
  return createImageBitmap(canvas);
}
