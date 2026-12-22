/**
 * annotate_depth: add data-depth (and, where the role makes it obvious, a
 * material and hover/press heights) to an HTML string, without a browser.
 * It applies the same role ladder as preview_depth (annotate.ts), and says
 * what it marked and why, so an assistant can explain or adjust it.
 *
 * Differences from the in-browser annotate():
 * - No layout, so no "too small to matter" check; instead text elements
 *   (headings, paragraphs, spans) are never given a box shadow.
 * - data-depth is relative to the nearest lit ancestor (docs/api.md, Markup),
 *   so a button inside a card gets 4, not 12, and ends up 12 above the page.
 * - An element whose nearest lit ancestor has the same role is a part of it
 *   (`card-title` inside `card`), not another card, and is left alone.
 * - Nothing ends up higher than DEPTH_RANGE.max above the page.
 */

import {
  describe,
  escapeAttr,
  type HtmlElement,
  insertAttributes,
  lineOf,
  matches,
  parseHtml,
  parseSelector,
} from "../../core/src/design-html.ts";
import {
  AUTO_INTERACTION,
  AUTO_MATERIAL,
  DEPTH_RANGE,
  depthRules,
  FIELD_TAGS,
  TEXT_TAGS,
} from "./annotate.ts";

export interface AnnotateOptions {
  /** Heights to set, CSS selector → px; default: the role ladder (AUTO_DEPTH). */
  depth?: Record<string, number>;
  /** Add data-material where the role makes it obvious (overlays: frosted). Default true. */
  materials?: boolean;
  /** Add data-depth-hover/-press to buttons. Default true. */
  interactive?: boolean;
  /**
   * Cut the fields you type or choose in into what they are on (FIELD_DEPTH).
   * Default false: their colour has to be darker than what is around them,
   * and that is in the page's CSS.
   */
  fields?: boolean;
}

export interface Annotation {
  /** 1-based line of the element's start tag. */
  line: number;
  element: string;
  depth: number;
  /** Height above the page once nesting is added up. */
  absolute: number;
  material?: string;
  hover?: number;
  press?: number;
  why: string;
}

export interface AnnotateResult {
  html: string;
  annotations: Annotation[];
  /** Elements that already had data-depth (kept as they are). */
  kept: number;
  /** Selectors this reader can't evaluate (combinators, pseudo-classes): skipped. */
  skipped: string[];
}

/** Which rule each element matched last (later rules win, as in annotate()). */
interface Role {
  index: number;
  selector: string;
  z: number;
}

/** A rule's selector, shortened for messages. */
const short = (s: string) => (s.length > 48 ? `${s.slice(0, 45)}…` : s);

/** Is this a rule for buttons (its selector names them)? */
const isButtonRule = (selector: string) => /\bbutton\b/.test(selector);

/** How deep `fields` cuts one in, px (the skill's ladder: 3 to 5). */
const FIELD_DEPTH = -4;
/** Inputs that aren't a box to type in. */
const NO_FIELD = /^(checkbox|radio|range|submit|button|reset|file|hidden|image|color)$/i;
const isField = (el: HtmlElement) =>
  FIELD_TAGS.has(el.tag) && !NO_FIELD.test(el.attrs.get("type") ?? "text");

export function annotateHtml(html: string, options: AnnotateOptions = {}): AnnotateResult {
  const doc = parseHtml(html);
  const rules = depthRules(options.depth);
  const custom = options.depth !== undefined && Object.keys(options.depth).length > 0;
  const skipped: string[] = [];

  // 1. Each element's role: the last rule that selects it.
  const roles = new Map<HtmlElement, Role>();
  rules.forEach(([selector, z], index) => {
    const parsed = parseSelector(selector);
    if (!parsed) {
      skipped.push(selector);
      return;
    }
    for (const el of doc.elements) if (matches(el, parsed)) roles.set(el, { index, selector, z });
  });

  // (Its own role, last: after any rule for a class it has.)
  if (options.fields && !custom)
    for (const el of doc.elements)
      if (isField(el))
        roles.set(el, { index: rules.length, selector: "a form field", z: FIELD_DEPTH });

  // 2. Walk in document order (parents before children), keeping each lit
  // element's absolute height so children can be made relative to it.
  const absolute = new Map<HtmlElement, number>();
  const roleOf = new Map<HtmlElement, number>(); // rule index of annotated elements
  const edits = new Map<HtmlElement, string>();
  const annotations: Annotation[] = [];
  let kept = 0;

  const litAncestor = (el: HtmlElement): HtmlElement | null => {
    for (let p = el.parent; p; p = p.parent) if (absolute.has(p)) return p;
    return null;
  };

  for (const el of doc.elements) {
    const own = el.attrs.get("data-depth");
    if (own !== undefined) {
      // Already marked: keep it, but remember its height for its children.
      kept++;
      const anc = litAncestor(el);
      const z = Number.parseFloat(own);
      absolute.set(el, (anc ? (absolute.get(anc) ?? 0) : 0) + (Number.isFinite(z) ? z : 0));
      continue;
    }
    const role = roles.get(el);
    if (!role) continue;
    const button = isButtonRule(role.selector);
    // Text casts its box, not its letters: leave it flat (unless it is a
    // button by role, a <span role="button">). A caller's own rules win.
    if (!custom && TEXT_TAGS.has(el.tag) && !button) continue;

    const anc = litAncestor(el);
    const base = anc ? (absolute.get(anc) ?? 0) : 0;
    // A card's parts (`card-body`, `card-title`) aren't cards of their own.
    if (anc && roleOf.get(anc) === role.index) continue;

    let z = role.z;
    let capped = false;
    if (base + z > DEPTH_RANGE.max) {
      z = Math.max(DEPTH_RANGE.max - base, 0);
      capped = true;
    }
    if (z === 0) continue;

    let text = ` data-depth="${z}"`;
    const a: Annotation = {
      line: lineOf(html, el.start),
      element: describe(el),
      depth: z,
      absolute: base + z,
      why: `matches "${short(role.selector)}" (${role.z} px)`,
    };
    if (anc)
      a.why += `; relative to ${describe(anc)} at ${base}, ${z < 0 ? "cut into it" : `so ${base + z} above the page`}`;
    if (capped) a.why += `; lowered to stay within ${DEPTH_RANGE.max} px above the page`;

    const material = AUTO_MATERIAL[role.z];
    if (options.materials !== false && !custom && material && !el.attrs.has("data-material")) {
      text += ` data-material="${escapeAttr(material)}"`;
      a.material = material;
      a.why += `; ${material}, as an overlay over content`;
    }
    if (options.interactive !== false && button) {
      if (!el.attrs.has("data-depth-hover") && AUTO_INTERACTION.hover > z) {
        text += ` data-depth-hover="${AUTO_INTERACTION.hover}"`;
        a.hover = AUTO_INTERACTION.hover;
      }
      if (!el.attrs.has("data-depth-press") && AUTO_INTERACTION.press < z) {
        text += ` data-depth-press="${AUTO_INTERACTION.press}"`;
        a.press = AUTO_INTERACTION.press;
      }
      if (a.hover !== undefined || a.press !== undefined)
        a.why += "; rises on hover, sinks on press";
    }

    edits.set(el, text);
    absolute.set(el, base + z);
    roleOf.set(el, role.index);
    annotations.push(a);
  }

  return { html: insertAttributes(html, edits), annotations, kept, skipped };
}

/** The annotations as a short list, one line each, for the tool's reply. */
export function summarize(r: AnnotateResult): string {
  const lines = r.annotations.map(
    (a) =>
      `- line ${a.line} ${a.element}: data-depth="${a.depth}"` +
      (a.material ? ` data-material="${a.material}"` : "") +
      (a.hover !== undefined ? ` data-depth-hover="${a.hover}"` : "") +
      (a.press !== undefined ? ` data-depth-press="${a.press}"` : "") +
      ` (${a.why})`,
  );
  const head =
    r.annotations.length === 0
      ? "Nothing to annotate: no element matched a role."
      : `Annotated ${r.annotations.length} element${r.annotations.length === 1 ? "" : "s"}:`;
  const tail: string[] = [];
  if (r.kept > 0) tail.push(`Kept ${r.kept} existing data-depth value${r.kept === 1 ? "" : "s"}.`);
  if (r.skipped.length > 0) {
    tail.push(
      `Skipped selectors this tool can't evaluate without a browser (combinators, pseudo-classes): ${r.skipped.join(" | ")}.`,
    );
  }
  return [head, ...lines, ...tail].join("\n");
}
