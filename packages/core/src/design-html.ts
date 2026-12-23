/**
 * A small HTML reader for the tools that work on markup without a browser
 * (annotate_depth, lint_depth). It is not a full HTML5 parser: it finds
 * elements, their attributes and how they nest, and remembers where each
 * start tag sits in the source, so attributes can be added by splicing text
 * in and the rest of the markup (formatting, comments, scripts) comes back
 * byte for byte. What it handles:
 *
 * - comments, doctypes and processing instructions (skipped);
 * - raw-text elements (`script`, `style`, `textarea`, `title`): their
 *   contents are never read as tags;
 * - void elements (`img`, `input`, `br`…) and self-closing `/>` (SVG);
 * - the common implied end tags: a `<p>` closed by a block, an `<li>` by
 *   the next `<li>`, table cells and rows, options;
 * - stray end tags (ignored) and unclosed elements (closed at the end).
 *
 * Selectors: `matches()` understands compound selectors (a tag or `*`,
 * `.class`, `#id`, and `[attr]`, `[attr=v]`, `~=`, `|=`, `^=`, `$=`, `*=`,
 * with an ` i` flag) in comma lists: everything the role ladder in
 * annotate.ts uses. Combinators and pseudo-classes need layout or a full
 * engine; `parseSelector` returns null for them, so callers can say which
 * selectors they skipped instead of guessing.
 */

export interface HtmlElement {
  /** Tag name, lower case. */
  tag: string;
  /** Attributes by lower-case name; a bare attribute has the value "". */
  attrs: Map<string, string>;
  parent: HtmlElement | null;
  children: HtmlElement[];
  /** Offset of the start tag's `<` in the source. */
  start: number;
  /**
   * Offset where a new attribute can be inserted: just after the last
   * attribute (or the tag name), before any whitespace, `/>` or `>`.
   */
  attrEnd: number;
  /** The element's own text (not its descendants'), whitespace collapsed. */
  text: string;
}

export interface HtmlDocument {
  source: string;
  /** Every element, in document order. */
  elements: HtmlElement[];
}

const VOID = new Set([
  "area",
  "base",
  "br",
  "col",
  "embed",
  "hr",
  "img",
  "input",
  "link",
  "meta",
  "source",
  "track",
  "wbr",
]);

/** Elements whose contents are text, never tags. */
const RAW_TEXT = new Set(["script", "style", "textarea", "title"]);

/** Start tags that close an open `<p>` (HTML's "closes a p element" list, abridged). */
const CLOSES_P = new Set([
  "address",
  "article",
  "aside",
  "blockquote",
  "details",
  "dialog",
  "div",
  "dl",
  "fieldset",
  "figure",
  "footer",
  "form",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "header",
  "hr",
  "main",
  "menu",
  "nav",
  "ol",
  "p",
  "pre",
  "section",
  "table",
  "ul",
]);

/**
 * Start tags that close an open element of the listed kinds when it is the
 * innermost one: `<li>` after `<li>`, a cell after a cell, and so on.
 */
const CLOSES_SIBLING: Record<string, readonly string[]> = {
  li: ["li"],
  dt: ["dt", "dd"],
  dd: ["dt", "dd"],
  option: ["option"],
  td: ["td", "th"],
  th: ["td", "th"],
  tr: ["td", "th", "tr"],
};

const isSpace = (c: string | undefined) =>
  c === " " || c === "\n" || c === "\t" || c === "\r" || c === "\f";

/** Read `source` into elements. Never throws: malformed markup reads as best it can. */
export function parseHtml(source: string): HtmlDocument {
  const elements: HtmlElement[] = [];
  const stack: HtmlElement[] = [];
  const top = () => stack[stack.length - 1];
  let i = 0;

  const addText = (text: string) => {
    const el = top();
    const t = text.replace(/\s+/g, " ").trim();
    if (el && t) el.text = el.text ? `${el.text} ${t}` : t;
  };

  while (i < source.length) {
    const lt = source.indexOf("<", i);
    if (lt < 0) {
      addText(source.slice(i));
      break;
    }
    if (lt > i) addText(source.slice(i, lt));
    i = lt;

    if (source.startsWith("<!--", i)) {
      const end = source.indexOf("-->", i + 4);
      i = end < 0 ? source.length : end + 3;
      continue;
    }
    if (source[i + 1] === "!" || source[i + 1] === "?") {
      const end = source.indexOf(">", i);
      i = end < 0 ? source.length : end + 1;
      continue;
    }
    if (source[i + 1] === "/") {
      // An end tag: close the nearest open element of that name, if any.
      const m = /^<\/([a-zA-Z][^\s/>]*)[^>]*>?/.exec(source.slice(i));
      if (!m) {
        addText("<");
        i += 1;
        continue;
      }
      const name = (m[1] ?? "").toLowerCase();
      for (let k = stack.length - 1; k >= 0; k--) {
        if (stack[k]?.tag === name) {
          stack.length = k;
          break;
        }
      }
      i += m[0].length;
      continue;
    }
    if (!/[a-zA-Z]/.test(source[i + 1] ?? "")) {
      // A lone "<" in text.
      addText("<");
      i += 1;
      continue;
    }

    // A start tag: its name, then attributes up to ">" or "/>".
    let j = i + 1;
    while (j < source.length && !isSpace(source[j]) && source[j] !== ">" && source[j] !== "/") j++;
    const tag = source.slice(i + 1, j).toLowerCase();
    const attrs = new Map<string, string>();
    let attrEnd = j;
    let selfClosing = false;
    while (j < source.length) {
      while (isSpace(source[j])) j++;
      const c = source[j];
      if (c === undefined) break;
      if (c === ">") {
        j++;
        break;
      }
      if (c === "/") {
        if (source[j + 1] === ">") {
          selfClosing = true;
          j += 2;
          break;
        }
        j++; // a stray slash between attributes
        continue;
      }
      let k = j;
      while (k < source.length && !isSpace(source[k]) && !"=/>".includes(source[k] ?? "")) k++;
      if (k === j) k++; // an "=" with no name: step over it
      const name = source.slice(j, k).toLowerCase();
      j = k;
      let p = j;
      while (isSpace(source[p])) p++;
      let value = "";
      if (source[p] === "=") {
        p++;
        while (isSpace(source[p])) p++;
        const q = source[p];
        if (q === '"' || q === "'") {
          const close = source.indexOf(q, p + 1);
          const end = close < 0 ? source.length : close;
          value = source.slice(p + 1, end);
          j = Math.min(end + 1, source.length);
        } else {
          let e = p;
          while (e < source.length && !isSpace(source[e]) && source[e] !== ">") e++;
          value = source.slice(p, e);
          j = e;
        }
      }
      const before = attrs.get(name);
      if (name && name !== "=" && before === undefined) attrs.set(name, decodeEntities(value));
      // Vue's `class` beside `:class` (and style): an element has both.
      else if (name === "class" || name === "style")
        attrs.set(name, `${before}${name === "class" ? " " : "; "}${decodeEntities(value)}`);
      attrEnd = j;
    }

    // Implied end tags, then the element itself.
    if (CLOSES_P.has(tag) && top()?.tag === "p") stack.pop();
    const siblings = CLOSES_SIBLING[tag];
    if (siblings) {
      while (top() && siblings.includes(top()?.tag ?? "")) stack.pop();
    }
    const parent = top() ?? null;
    const el: HtmlElement = { tag, attrs, parent, children: [], start: lt, attrEnd, text: "" };
    parent?.children.push(el);
    elements.push(el);
    i = j;

    if (RAW_TEXT.has(tag) && !selfClosing) {
      // Skip to the matching end tag without reading tags inside.
      const close = source.toLowerCase().indexOf(`</${tag}`, i);
      const end = close < 0 ? source.length : close;
      if (tag === "textarea" || tag === "title") {
        stack.push(el);
        addText(source.slice(i, end));
        stack.pop();
      }
      const gt = close < 0 ? -1 : source.indexOf(">", close);
      i = gt < 0 ? source.length : gt + 1;
      continue;
    }
    if (!VOID.has(tag) && !selfClosing) stack.push(el);
  }
  return { source, elements };
}

/** The few entities attribute values commonly carry. */
function decodeEntities(value: string): string {
  if (!value.includes("&")) return value;
  return value
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

/** Escape a value for a double-quoted attribute. */
export function escapeAttr(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/"/g, "&quot;");
}

/** 1-based line of an offset in the source. */
export function lineOf(source: string, offset: number): number {
  let line = 1;
  for (let k = 0; k < offset && k < source.length; k++) if (source[k] === "\n") line++;
  return line;
}

/** A short label for an element in messages: `<div class="card">`, `<button id="buy">`. */
export function describe(el: HtmlElement): string {
  const id = el.attrs.get("id");
  const cls = el.attrs.get("class")?.trim().split(/\s+/).slice(0, 2).join(" ");
  if (id) return `<${el.tag} id="${id}">`;
  if (cls) return `<${el.tag} class="${cls}">`;
  return `<${el.tag}>`;
}

/**
 * Insert attributes into start tags: `edits` maps an element to the text
 * to add (` data-depth="8"`, leading space included). Returns the new source.
 */
export function insertAttributes(source: string, edits: Map<HtmlElement, string>): string {
  const sorted = [...edits].sort(([a], [b]) => b.attrEnd - a.attrEnd);
  let out = source;
  for (const [el, text] of sorted) out = out.slice(0, el.attrEnd) + text + out.slice(el.attrEnd);
  return out;
}

// ---------------------------------------------------------------------------
// Selectors

interface AttrTest {
  name: string;
  op: "" | "=" | "~=" | "|=" | "^=" | "$=" | "*=";
  value: string;
  ci: boolean; // the ` i` flag: compare case-insensitively
}

/** One compound selector: everything must hold of the same element. */
interface Compound {
  tag: string | null; // null or "*": any
  ids: string[];
  classes: string[];
  attrs: AttrTest[];
}

/** A selector list; null when any part needs something this reader lacks. */
export type Selector = Compound[];

/** Split on commas that aren't inside brackets or quotes. */
function splitList(selector: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let quote = "";
  let from = 0;
  for (let k = 0; k < selector.length; k++) {
    const c = selector[k];
    if (quote) {
      if (c === quote) quote = "";
    } else if (c === '"' || c === "'") quote = c;
    else if (c === "[" || c === "(") depth++;
    else if (c === "]" || c === ")") depth--;
    else if (c === "," && depth === 0) {
      parts.push(selector.slice(from, k));
      from = k + 1;
    }
  }
  parts.push(selector.slice(from));
  return parts.map((p) => p.trim()).filter(Boolean);
}

const IDENT = /^-?[a-zA-Z_][\w-]*/;
const ATTR =
  /^\[\s*([^\s~|^$*=\]]+)\s*(?:(=|~=|\|=|\^=|\$=|\*=)\s*("[^"]*"|'[^']*'|[^\s\]]+)\s*([iIsS])?\s*)?\]/;

function parseCompound(text: string): Compound | null {
  const c: Compound = { tag: null, ids: [], classes: [], attrs: [] };
  let rest = text;
  const tag = /^(\*|[a-zA-Z][\w-]*)/.exec(rest);
  if (tag?.[1]) {
    c.tag = tag[1] === "*" ? null : tag[1].toLowerCase();
    rest = rest.slice(tag[1].length);
  }
  while (rest) {
    if (rest[0] === "." || rest[0] === "#") {
      const m = IDENT.exec(rest.slice(1));
      if (!m) return null;
      (rest[0] === "." ? c.classes : c.ids).push(m[0]);
      rest = rest.slice(1 + m[0].length);
    } else if (rest[0] === "[") {
      const m = ATTR.exec(rest);
      if (!m) return null;
      let value = m[3] ?? "";
      if (value.startsWith('"') || value.startsWith("'")) value = value.slice(1, -1);
      c.attrs.push({
        name: (m[1] ?? "").toLowerCase(),
        op: (m[2] ?? "") as AttrTest["op"],
        value,
        ci: m[4] === "i" || m[4] === "I",
      });
      rest = rest.slice(m[0].length);
    } else {
      return null; // a combinator, pseudo-class or anything else
    }
  }
  return c;
}

/** Parse a selector list, or null if any part is beyond this reader. */
export function parseSelector(selector: string): Selector | null {
  const parts = splitList(selector);
  if (parts.length === 0) return null;
  const out: Compound[] = [];
  for (const p of parts) {
    const c = parseCompound(p);
    if (!c) return null;
    out.push(c);
  }
  return out;
}

function attrMatches(el: HtmlElement, t: AttrTest): boolean {
  const raw = el.attrs.get(t.name);
  if (raw === undefined) return false;
  if (t.op === "") return true;
  const have = t.ci ? raw.toLowerCase() : raw;
  const want = t.ci ? t.value.toLowerCase() : t.value;
  switch (t.op) {
    case "=":
      return have === want;
    case "~=":
      return have.split(/\s+/).includes(want);
    case "|=":
      return have === want || have.startsWith(`${want}-`);
    case "^=":
      return want !== "" && have.startsWith(want);
    case "$=":
      return want !== "" && have.endsWith(want);
    case "*=":
      return want !== "" && have.includes(want);
  }
}

/** Does `el` match any compound in the list? */
export function matches(el: HtmlElement, selector: Selector): boolean {
  return selector.some((c) => {
    if (c.tag && c.tag !== el.tag) return false;
    if (c.ids.some((id) => el.attrs.get("id") !== id)) return false;
    const classes = (el.attrs.get("class") ?? "").split(/\s+/);
    if (c.classes.some((cls) => !classes.includes(cls))) return false;
    return c.attrs.every((t) => attrMatches(el, t));
  });
}
