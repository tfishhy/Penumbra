/**
 * lint_depth: read an HTML string and warn about depth markup that reads
 * badly once lit. No browser: it sees the markup only (attributes, nesting,
 * inline styles), not the page's CSS, so each rule is phrased as advice.
 *
 * The rules are data: each has an id (to quote, or to switch off with
 * `disable`), a severity, a one-line summary, and a check that returns its
 * findings. Their thresholds come from the engine's documentation
 * (docs/api.md) and the penumbra-depth skill, cited on each rule.
 */
import { AUTO_INTERACTION, DEPTH_RANGE, FIELD_TAGS, TEXT_TAGS } from "./annotate.ts";
import { describe, type HtmlDocument, type HtmlElement, lineOf, parseHtml } from "./html.ts";

export type Severity = "error" | "warning" | "info";

export interface Finding {
  rule: string;
  severity: Severity;
  /** 1-based line of the element's start tag (0: about the whole page). */
  line: number;
  element: string;
  message: string;
}

export interface LintOptions {
  /** Rule ids to skip. */
  disable?: string[];
  /**
   * How many backlights before the slots warning. Default 3: since tiled
   * light culling (roadmap 17.4) seven cost about +3 % GPU time, so the
   * limit is the 8 light slots they share with the scene's own lights.
   */
  maxBacklights?: number;
  /**
   * Lights the app's scene already has: element lights (data-light,
   * data-backlight) count toward the 8 after these. Default 2, the theme's
   * own rig (a sun and a sky).
   */
  sceneLights?: number;
  /** Distinct heights before the "too many levels" note. Default 4 (the skill: three or four). */
  maxLevels?: number;
  /** The scene's `night` (0–1), for the night rules. Default 0. */
  night?: number;
  /** The strength of the scene's sky (ambient) light, the room's fill at night. Default 0.3. */
  fill?: number;
}

/** What every rule's check gets. */
export interface LintContext {
  doc: HtmlDocument;
  /** Elements with a data-depth, in document order. */
  lit: HtmlElement[];
  /** data-depth as a number (NaN when it isn't one). */
  depth: (el: HtmlElement) => number;
  /** The nearest ancestor with a data-depth. */
  litParent: (el: HtmlElement) => HtmlElement | null;
  /** Height above the page: the element's depth plus its lit ancestors'. */
  absolute: (el: HtmlElement) => number;
  options: Required<LintOptions>;
  /** A finding about an element (rule id and severity are filled in by the runner). */
  at: (el: HtmlElement, message: string) => Omit<Finding, "rule" | "severity">;
}

export interface LintRule {
  id: string;
  severity: Severity;
  summary: string;
  check: (ctx: LintContext) => Omit<Finding, "rule" | "severity">[];
}

/** The engine's light limit (MAX_LIGHTS in penumbra-light; a test keeps them equal). */
export const MAX_LIGHTS = 8;

const DEFAULTS: Required<LintOptions> = {
  disable: [],
  maxBacklights: 3,
  sceneLights: 2,
  maxLevels: 4,
  night: 0,
  fill: 0.3,
};

const num = (v: string | undefined) => (v === undefined ? Number.NaN : Number(v.trim()));
const inLadder = (z: number) => Number.isFinite(z) && z >= DEPTH_RANGE.min && z <= DEPTH_RANGE.max;

/** Things you click: buttons, links, and their ARIA and input equivalents. */
const isInteractive = (el: HtmlElement) =>
  el.tag === "button" ||
  (el.tag === "a" && el.attrs.has("href")) ||
  el.attrs.get("role") === "button" ||
  (el.tag === "input" && ["submit", "button", "reset"].includes(el.attrs.get("type") ?? ""));

/** An element that is a light: data-light wins over data-backlight (docs/api.md). */
const lightKind = (el: HtmlElement): "light" | "backlight" | null =>
  el.attrs.has("data-light") ? "light" : el.attrs.has("data-backlight") ? "backlight" : null;

/** The inline style declares a background (colour or image) of its own. */
const hasInlineBackground = (el: HtmlElement) =>
  /(^|;)\s*background(-color|-image)?\s*:/i.test(el.attrs.get("style") ?? "");

export const RULES: readonly LintRule[] = [
  {
    id: "depth-off-ladder",
    severity: "error",
    summary: `data-depth (and hover, press) must be a number from ${DEPTH_RANGE.min} to ${DEPTH_RANGE.max} px.`,
    check: ({ doc, at }) => {
      const out: ReturnType<LintRule["check"]> = [];
      for (const el of doc.elements) {
        for (const name of ["data-depth", "data-depth-hover", "data-depth-press"]) {
          const raw = el.attrs.get(name);
          if (raw === undefined) continue;
          const z = num(raw);
          if (!inLadder(z)) {
            out.push(
              at(
                el,
                `${name}="${raw}" is ${Number.isFinite(z) ? "outside" : "not on"} the ${DEPTH_RANGE.min}–${DEPTH_RANGE.max} px ladder` +
                  (Number.isFinite(z) && z > DEPTH_RANGE.max
                    ? "; past ~40 px an element looks like it is flying (dialogs sit at 24–32)."
                    : "."),
              ),
            );
          }
        }
      }
      return out;
    },
  },
  {
    id: "stack-too-high",
    severity: "warning",
    summary: `Nested depths add up; nothing should end up more than ${DEPTH_RANGE.max} px above the page.`,
    check: ({ lit, depth, absolute, litParent, at }) =>
      lit
        .filter((el) => inLadder(depth(el)) && litParent(el) && absolute(el) > DEPTH_RANGE.max)
        .map((el) =>
          at(
            el,
            `ends up ${absolute(el)} px above the page (data-depth is relative to the nearest lit ancestor, and these add up).`,
          ),
        ),
  },
  {
    id: "nested-absolute",
    severity: "warning",
    summary:
      "A lit child at least as high as its lit parent: probably written as a height above the page, but data-depth is relative.",
    check: ({ lit, depth, litParent, absolute, at }) =>
      lit.flatMap((el) => {
        const parent = litParent(el);
        if (!parent) return [];
        const z = depth(el);
        const pz = depth(parent);
        // Low parents (a 2 px sidebar holding 8 px cards) are a normal pattern.
        if (!Number.isFinite(z) || !Number.isFinite(pz) || pz < 4 || z < pz) return [];
        return [
          at(
            el,
            `data-depth="${z}" inside ${describe(parent)} at ${pz} puts it ${absolute(el)} px above the page. ` +
              `If ${z} was meant as its height above the page, write ${Math.max(z - pz, 0)}; an element inside a card usually takes 2–4.`,
          ),
        ];
      }),
  },
  {
    id: "hover-press-order",
    severity: "warning",
    summary: "data-depth-hover should rise above data-depth, and data-depth-press sink below it.",
    check: ({ lit, depth, at }) =>
      lit.flatMap((el) => {
        const z = depth(el);
        const hover = num(el.attrs.get("data-depth-hover"));
        const press = num(el.attrs.get("data-depth-press"));
        const out: ReturnType<LintRule["check"]> = [];
        if (Number.isFinite(hover) && hover <= z)
          out.push(at(el, `hovers at ${hover}, not above its rest height ${z}: it would sink.`));
        if (Number.isFinite(press) && press >= z)
          out.push(at(el, `presses to ${press}, not below its rest height ${z}: it would rise.`));
        return out;
      }),
  },
  {
    id: "too-many-lights",
    severity: "error",
    summary: `At most ${MAX_LIGHTS} lights per scene, the app's own first; element lights past that aren't lit.`,
    check: ({ doc, options, at }) => {
      const lights = doc.elements.filter((el) => lightKind(el) !== null);
      const room = Math.max(MAX_LIGHTS - options.sceneLights, 0);
      return lights
        .slice(room)
        .map((el, k) =>
          at(
            el,
            `element light ${room + k + 1} of ${lights.length}: with ${options.sceneLights} scene light(s), only ${room} fit in the ${MAX_LIGHTS}; this one won't shine.`,
          ),
        );
    },
  },
  {
    id: "backlight-cost",
    severity: "warning",
    summary:
      "Each data-backlight takes one of the 8 light slots; it costs only the pixels within its reach (roadmap 17.4: 7 backlights +3% GPU time).",
    check: ({ doc, options }) => {
      const n = doc.elements.filter((el) => lightKind(el) === "backlight").length;
      if (n <= options.maxBacklights) return [];
      return [
        {
          line: 0,
          element: "(page)",
          message: `${n} backlights take ${n} of the 8 light slots the scene's own lights share; keep them to the few elements that float (more than ${options.maxBacklights} is rarely worth it).`,
        },
      ];
    },
  },
  {
    id: "night-without-fill",
    severity: "warning",
    summary:
      "At night the page away from its lights falls dark; a sky (ambient) of 0.2–0.3 keeps muted text readable there (0.3: 3:1).",
    check: ({ options }) => {
      if (options.night < 0.5 || options.fill >= 0.2) return [];
      return [
        {
          line: 0,
          element: "(scene)",
          message: `night ${options.night} with a sky of ${options.fill}: text away from the lights will be hard to read; use an ambient light of 0.2–0.3 unless the room is meant to be dark.`,
        },
      ];
    },
  },
  {
    id: "text-box-shadow",
    severity: "warning",
    summary:
      "Text with a data-depth casts the shadow of its box, a grey rectangle around letters that have none.",
    check: ({ lit, depth, at }) =>
      lit
        .filter(
          (el) =>
            TEXT_TAGS.has(el.tag) &&
            depth(el) > 0 &&
            !el.attrs.has("data-depth-shape") &&
            el.attrs.get("role") !== "button" &&
            !hasInlineBackground(el),
        )
        .map((el) =>
          at(
            el,
            `a ${el.tag} casts a rectangle, not its letters. Remove data-depth, use data-depth-shape="text" (large headings), or data-depth-text to emboss it; ignore this if its CSS gives it a background (a chip).`,
          ),
        ),
  },
  {
    id: "field-depth",
    severity: "info",
    summary: "Form fields sit in the surface; the skill leaves inputs, selects and textareas flat.",
    check: ({ lit, depth, at }) =>
      lit
        .filter((el) => FIELD_TAGS.has(el.tag) && !isInteractive(el) && depth(el) > 0)
        .map((el) => at(el, "a raised field reads as a button; leave fields flat.")),
  },
  {
    id: "inline-box-shadow",
    severity: "warning",
    summary:
      "A box-shadow on a lit element doubles its shadow with WebGPU (and wins over the CSS fallback's).",
    check: ({ lit, at }) =>
      lit
        .filter((el) => /(^|;)\s*box-shadow\s*:/i.test(el.attrs.get("style") ?? ""))
        .map((el) => at(el, "has an inline box-shadow as well as a data-depth; drop one of them.")),
  },
  {
    id: "too-many-levels",
    severity: "info",
    summary:
      "Depth reads as hierarchy: three or four distinct heights per screen; more reads as noise.",
    check: ({ lit, absolute, depth, options }) => {
      const levels = new Set(lit.filter((el) => depth(el) > 0).map(absolute));
      if (levels.size <= options.maxLevels) return [];
      return [
        {
          line: 0,
          element: "(page)",
          message: `${levels.size} distinct heights above the page (${[...levels].sort((a, b) => a - b).join(", ")}); siblings of one kind should share one.`,
        },
      ];
    },
  },
  {
    id: "interactive-no-hover",
    severity: "info",
    summary:
      "Raised buttons and links can rise on hover and sink on press (data-depth-hover, -press).",
    check: ({ lit, depth, at }) =>
      lit
        .filter(
          (el) =>
            isInteractive(el) &&
            depth(el) > 0 &&
            !el.attrs.has("data-depth-hover") &&
            !el.attrs.has("data-depth-press"),
        )
        .map((el) =>
          at(
            el,
            `optional: data-depth-hover="${Math.max(AUTO_INTERACTION.hover, depth(el) + 4)}" data-depth-press="${Math.min(AUTO_INTERACTION.press, depth(el))}" makes it respond (eased, and still under reduced motion).`,
          ),
        ),
  },
];

/** Run the rules over `html`; findings in document order, page-wide ones last. */
export function lintHtml(html: string, options: LintOptions = {}): Finding[] {
  const opts: Required<LintOptions> = { ...DEFAULTS, ...stripUndefined(options) };
  const doc = parseHtml(html);
  const lit = doc.elements.filter((el) => el.attrs.has("data-depth"));
  const depth = (el: HtmlElement) => num(el.attrs.get("data-depth"));
  const litParent = (el: HtmlElement) => {
    for (let p = el.parent; p; p = p.parent) if (p.attrs.has("data-depth")) return p;
    return null;
  };
  const memo = new Map<HtmlElement, number>();
  const absolute = (el: HtmlElement): number => {
    const known = memo.get(el);
    if (known !== undefined) return known;
    const z = depth(el);
    const parent = litParent(el);
    const total = (Number.isFinite(z) ? z : 0) + (parent ? absolute(parent) : 0);
    memo.set(el, total);
    return total;
  };
  const at = (el: HtmlElement, message: string) => ({
    line: lineOf(html, el.start),
    element: describe(el),
    message,
  });
  const ctx: LintContext = { doc, lit, depth, litParent, absolute, options: opts, at };
  const findings: Finding[] = [];
  for (const rule of RULES) {
    if (opts.disable.includes(rule.id)) continue;
    for (const f of rule.check(ctx))
      findings.push({ rule: rule.id, severity: rule.severity, ...f });
  }
  return findings.sort((a, b) => (a.line || Infinity) - (b.line || Infinity));
}

function stripUndefined<T extends object>(o: T): Partial<T> {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as Partial<T>;
}

/** The findings as text, one line each, for the tool's reply. */
export function formatFindings(findings: Finding[]): string {
  if (findings.length === 0) return "No depth problems found.";
  const count = (s: Severity) => findings.filter((f) => f.severity === s).length;
  const head = `${count("error")} error(s), ${count("warning")} warning(s), ${count("info")} suggestion(s):`;
  return [
    head,
    ...findings.map(
      (f) =>
        `- [${f.severity}] ${f.rule}${f.line ? ` line ${f.line}` : ""} ${f.element}: ${f.message}`,
    ),
  ].join("\n");
}
