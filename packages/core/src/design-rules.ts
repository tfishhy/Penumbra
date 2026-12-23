/** Reads stylesheets, for the checkers of markup (design-lint.ts) and of CSS (design-css.ts). */

/** A block of a stylesheet: whom it is about, and what it says. */
export interface CssRule {
  /** As written, with what it is nested in: `.list > .card`; "" outside of any. */
  selector: string;
  declarations: { name: string; value: string; line: number }[];
  /** Only on paper. */
  print?: boolean;
}

/** A list of selectors, one by one: `.a, .b:is(p, h2)` is two. */
const each = (selector: string) => selector.split(/\s*,\s*(?![^(]*\))/);

/** A selector within others: `h2, &:hover` in `.a, .b` is each of the two in each of the two. */
const nested = (around: string, own: string) =>
  around
    ? each(around)
        .flatMap((a) =>
          each(own).map((o) => (o.includes("&") ? o.replaceAll("&", a) : `${a} ${o}`)),
        )
        .join(", ")
    : own.replaceAll("&", "").trim();

/**
 * The rules of a stylesheet, CSS or SCSS, with their lines. Not a parser of
 * all of it: blocks, declarations, comments, and strings and brackets, whose
 * insides are left alone.
 */
export function cssRules(source: string): CssRule[] {
  // (Comments out, their lines stay. `//` is one in SCSS, and in CSS an error.)
  const css = source
    .replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, " "))
    .replace(/(^|[\s;{}])\/\/[^\n]*/g, "$1");
  const out: CssRule[] = [];
  const open: CssRule[] = [];
  let line = 1;
  let text = "";
  let from = 1; // the line `text` starts on
  let quote = "";
  let escaped = false;
  let brackets = 0;
  const say = () => {
    const [, name = "", value = ""] = /^\s*([\w-]+)\s*:\s*([\s\S]*?)\s*$/.exec(text) ?? [];
    if (name) open[open.length - 1]?.declarations.push({ name, value, line: from });
    text = "";
  };
  for (const c of css) {
    if (c === "\n") line++;
    if (!text.trim()) from = line;
    if (escaped) {
      escaped = false;
      text += c;
    } else if (c === "\\") {
      escaped = true;
      text += c;
    } else if (quote) {
      if (c === quote) quote = "";
      text += c;
    } else if (c === '"' || c === "'") {
      quote = c;
      text += c;
    } else if (brackets > 0 || c === "(") {
      brackets += c === "(" ? 1 : c === ")" ? -1 : 0;
      text += c;
    } else if (c === "{") {
      const own = text.trim().replace(/\s+/g, " ");
      const around = open[open.length - 1]?.selector ?? "";
      // (@media and the like are about nobody new.)
      const selector = own.startsWith("@") ? around : nested(around, own);
      const print = open[open.length - 1]?.print || /^@media\s+print\b/i.test(own);
      const rule: CssRule = { selector, declarations: [], ...(print && { print }) };
      open.push(rule);
      out.push(rule);
      text = "";
    } else if (c === "}") {
      say();
      open.pop();
    } else if (c === ";") say();
    else text += c;
  }
  return out;
}

/**
 * A stylesheet with nothing nested in it: what is said of a class itself is
 * then in braces after its name. Without the rules that wait for the lighting
 * (`:root:not([data-penumbra-lit]) .card`): their shadows go when it is there.
 */
export function flatRules(source: string): string {
  return cssRules(source)
    .filter(
      (r) =>
        r.selector &&
        !r.print &&
        r.declarations.length &&
        !/:not\(\[data-penumbra-lit/.test(r.selector),
    )
    .map((r) => {
      const said = r.declarations.map((d) => `${d.name}: ${d.value.replace(/[{}]/g, "")}`);
      return `${r.selector} { ${said.join("; ")} }`;
    })
    .join("\n");
}
