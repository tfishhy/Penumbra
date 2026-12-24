/**
 * The checker for lighting said in a stylesheet (`--lit-depth: 12`,
 * penumbra-light/css). A rule that sets such properties describes an element,
 * so it is written as one, and the checks for markup (design-lint.ts) say what
 * they would of that. What only a stylesheet can get wrong is checked here.
 */
import { PROPERTIES, SCENE } from "./css-names.ts";
import { parseHtml } from "./design-html.ts";
import { type Finding, lintHtml, readableMarkup } from "./design-lint.ts";
import { type CssRule, cssRules } from "./design-rules.ts";
import { MATERIAL_NAMES } from "./material.ts";
import { PRESET_NAMES } from "./presets.ts";

/** How many letters have to change to make b of a. */
function apart(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++)
      next[j] = Math.min(
        (row[j] ?? 0) + 1,
        (next[j - 1] ?? 0) + 1,
        (row[j - 1] ?? 0) + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    row = next;
  }
  return row[b.length] ?? 0;
}
const nearest = (word: string, words: readonly string[]) =>
  words
    .map((w) => [apart(word, w), w] as const)
    .filter(([n]) => n <= 2)
    .sort(([a], [b]) => a - b)[0]?.[1];

const isRoot = (selector: string) =>
  selector.split(",").some((s) => /(^|\s)(:root|html)([.:[#][^\s>+~]*)?$/.test(s.trim()));
const cut = (s: string) => (s.length > 60 ? `${s.slice(0, 57)}…` : s);
const quoted = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;");
/** What can't be read from the file: another value's, or a sum. */
const unknown = (value: string) => /var\(|calc\(|env\(|[$#]\{|\$|@/.test(value);
const CHOICES: Record<string, readonly string[]> = {
  material: MATERIAL_NAMES,
  shape: ["alpha", "text", "frame"],
  preset: PRESET_NAMES,
  theme: ["light", "dark", "auto", "page"],
};

/** The rules of `lintHtml` that are about one element alone, whatever is around it. */
const ALONE = new Set([
  "depth-off-ladder",
  "hover-press-order",
  "bevel-value",
  "texture-name",
  "light-attributes",
]);

/** A message about attributes, in the stylesheet's words. */
const inCss = (message: string) =>
  Object.entries(PROPERTIES)
    .sort(([, a], [, b]) => b.length - a.length) // data-light is in data-light-hover
    .reduce(
      (text, [name, attribute]) =>
        text
          .replace(new RegExp(`${attribute}="([^"]*)"`, "g"), `--lit-${name}: $1`)
          .replaceAll(attribute, `--lit-${name}`),
      message,
    );

/** A rule with `--lit-` properties as the element it describes. */
function elementOf(rule: CssRule): string {
  const attributes = rule.declarations.flatMap(({ name, value }) => {
    const attribute = PROPERTIES[name.replace(/^--lit-/, "")];
    if (!name.startsWith("--lit-") || !attribute || value === "none" || unknown(value)) return [];
    const plain = value.replace(/^(["'])(.*)\1$/, "$2").replace(/^(-?[\d.]+)px$/, "$1");
    return [`${attribute}="${quoted(plain === "auto" ? "" : plain)}"`];
  });
  // (Named after the last class of its selector, for messages.)
  const name = rule.selector
    .match(/\.[\w-]+/g)
    ?.pop()
    ?.slice(1);
  const named = name ? [`class="${name}"`] : [];
  return attributes.length ? `<div ${[...named, ...attributes].join(" ")}></div>` : "";
}

/**
 * A stylesheet's lighting as markup, an element for each rule on the rule's
 * own line: what `checkBrief` compares with a project's brief.
 */
export function stylesAsMarkup(source: string): string {
  const lines: string[] = [];
  for (const rule of cssRules(source)) {
    const at = rule.declarations.find((d) => d.name.startsWith("--lit-"))?.line;
    if (at) lines[at - 1] = (lines[at - 1] ?? "") + elementOf(rule);
  }
  return Array.from(lines, (l) => l ?? "").join("\n");
}

/** The stylesheets in a page or a component, each on the lines it has there. */
export function stylesIn(markup: string): string {
  const blank = (s: string) => s.replace(/[^\n]/g, " ");
  let out = "";
  let from = 0;
  for (const m of markup.matchAll(/(<style\b[^>]*>)([\s\S]*?)<\/style>/gi)) {
    const start = m.index + (m[1]?.length ?? 0);
    out += blank(markup.slice(from, start)) + (m[2] ?? "");
    from = start + (m[2]?.length ?? 0);
  }
  return out;
}

/** A stylesheet beside the page: not one of another site, or from the site's root. */
const isBeside = (path: string) => /^(?!\/|[a-z][\w+.-]*:)[^{}<>\n]+\.(css|scss|pcss)$/i.test(path);

/**
 * The stylesheets a page or a component takes from files beside it, as it
 * writes them: `<link rel="stylesheet" href="./x.css">`, Vue's
 * `<style src="./x.css">`, and `import "./x.css"` or `import s from
 * "./x.module.css"`, or by one of the usual short names for a project's own folder
 * (`@/x.css`, `~/x.css`, `$lib/x.css`). Give their text to `lintHtml` as `css`.
 */
export function linkedStyles(markup: string): string[] {
  const out = parseHtml(readableMarkup(markup)).elements.flatMap(({ tag, attrs }) => {
    const rel = (attrs.get("rel") ?? "").toLowerCase().split(/\s+/);
    // (One for print, or one that is off, doesn't draw the page.)
    const on = rel.includes("stylesheet") && !rel.includes("alternate") && !attrs.has("disabled");
    const path =
      tag === "style"
        ? attrs.get("src")
        : tag === "link" && on && !/^\s*print\s*$/i.test(attrs.get("media") ?? "")
          ? attrs.get("href")
          : undefined;
    return path ? [path.trim().replace(/[?#].*$/, "")] : [];
  });
  // (With a ?raw or ?url after it, an import is a text, not a style.)
  const imports =
    /(?:^|[;>])\s*import\s*(?:[\w$*{},\s]{1,300}?\sfrom\s*)?(["'])((?:\.\.?|[@~]|\$lib)\/[^"'\n]+)\1/gm;
  for (const m of markup.replace(/<!--[\s\S]*?-->/g, "").matchAll(imports)) out.push(m[2] ?? "");
  return [...new Set(out.filter(isBeside))];
}

/**
 * The stylesheets that one takes in, as it writes them: `@import "./x.css"` and
 * `@import url(x.css)`, and Sass's `@use "x"`. Not those for paper only.
 */
export function importedStyles(css: string): string[] {
  const said = css.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[\s;{}])\/\/[^\n]*/g, "$1");
  const imports = /@(?:import|use|forward)\s+(?:url\(\s*)?(["']?)([^"')\s;]+)\1\s*\)?([^;]*)/g;
  const out: string[] = [];
  for (const [, , path = "", rest = ""] of said.matchAll(imports))
    if (!/^(\/|[a-z][\w+.-]*:)/i.test(path) && !/^\s*print\s*$/i.test(rest)) out.push(path);
  return [...new Set(out)];
}

/** What is wrong or weak in the `--lit-` properties of a stylesheet, in its order. */
export function lintCss(source: string): Finding[] {
  if (!source.includes("--lit-")) return [];
  const findings: Finding[] = [];
  for (const rule of cssRules(source)) {
    const lit = rule.declarations.filter((d) => d.name.startsWith("--lit-"));
    const [first] = lit;
    if (!first) continue;
    const element = cut(rule.selector) || "(no selector)";
    const root = isRoot(rule.selector);
    const say = (id: string, severity: Finding["severity"], line: number, message: string) =>
      findings.push({ rule: id, severity, line, element, message });

    for (const { name, value, line } of lit) {
      const short = name.slice(6);
      const known = [...Object.keys(PROPERTIES), ...SCENE];
      if (!known.includes(short)) {
        const near = nearest(short, known);
        const meant = near ? ` Did you mean --lit-${near}?` : "";
        say("css-property", "error", line, `there is no ${name}, so it does nothing.${meant}`);
        continue;
      }
      const choices = CHOICES[short];
      const plain = value.replace(/["']/g, "").replace(/\s*!important$/, "");
      if (choices && !unknown(plain) && !["none", ...choices].includes(plain)) {
        const near = nearest(plain, choices);
        say(
          "css-value",
          "error",
          line,
          `${name}: ${plain} isn't one of ${choices.join(", ")}.${near ? ` Did you mean ${near}?` : ""}`,
        );
      }
      // (`texture` is one of both: the page's own on :root.)
      if (root && !SCENE.includes(short) && short !== "texture")
        say(
          "css-root",
          "warning",
          line,
          `${name} on :root lights nothing, and it isn't inherited. Put a variable of your own there (--raise: ${value}) and ${name}: var(--raise) on the elements.`,
        );
      if (!root && SCENE.includes(short))
        say(
          "css-root",
          "warning",
          line,
          `${name} is about the whole scene and is read on :root only.`,
        );
    }

    for (const f of lintHtml(elementOf(rule)))
      if (ALONE.has(f.rule))
        findings.push({
          ...f,
          line: first.line,
          element,
          message: inCss(f.message),
        });

    const shadow = rule.declarations.find((d) => d.name === "box-shadow");
    if (
      shadow &&
      lit.some((d) => d.name === "--lit-depth" && !/^(0|none)\b/.test(d.value)) &&
      !/^(none|0|unset|initial)$|\binset\b/.test(shadow.value) &&
      // A ring (no blur, no offset) is a line, not a shadow.
      !/^0(px)? 0(px)? 0(px)? /.test(shadow.value)
    )
      say(
        "css-shadow",
        "warning",
        shadow.line,
        "has a box-shadow beside the shadow its --lit-depth casts. Take it off: only one of them follows the light.",
      );
  }
  return findings.sort((a, b) => a.line - b.line);
}
