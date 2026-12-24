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
import { hueOf, LIVE_LEAST } from "./design-critique.ts";
import { describe, type HtmlDocument, type HtmlElement, lineOf, parseHtml } from "./design-html.ts";
import { AUTO_INTERACTION, DEEPEST, DEPTH_RANGE, FIELD_TAGS, TEXT_TAGS } from "./design-ladder.ts";
import { flatRules } from "./design-rules.ts";
import { TEXTURES } from "./texture-names.ts";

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
  /**
   * The text of the stylesheets the page takes from files (`linkedStyles`
   * finds them): read like its own <style>. Default none.
   */
  css?: string;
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
  /** The page's stylesheets, its <style> elements and `options.css`, with nothing nested. */
  css: string;
  /** A finding about an element (rule id and severity are filled in by the runner). */
  at: (el: HtmlElement, message: string) => Omit<Finding, "rule" | "severity">;
}

export interface LintRule {
  id: string;
  severity: Severity;
  summary: string;
  /** A finding may lower its rule's severity where the check is less sure. */
  check: (ctx: LintContext) => (Omit<Finding, "rule" | "severity"> & { severity?: Severity })[];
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
  css: "",
};

const num = (v: string | undefined) => (v === undefined ? Number.NaN : Number(v.trim()));
/** A value a template or a stylesheet works out (`{on ? -2 : 6}`, `var(--raise)`): not known here. */
const unknown = (value: string) => /[{}$]|var\(|<%/.test(value);
/** The textures there are. */
export const TEXTURE_NAMES: readonly string[] = TEXTURES;

const inLadder = (z: number) => Number.isFinite(z) && z >= -DEEPEST && z <= DEPTH_RANGE.max;

/** A design system's fields: sl-input, md-outlined-text-field, ion-textarea. */
const FIELD_PARTS = /-(input|textarea|select|text-field)$/;

/** Things you click: buttons, links, and their ARIA and input equivalents. */
const isInteractive = (el: HtmlElement) =>
  el.tag === "button" ||
  // A design system's: sl-button, md-filled-button, md-fab, ion-button.
  /-(button|fab)$/.test(el.tag) ||
  (el.tag === "a" && el.attrs.has("href")) ||
  el.attrs.get("role") === "button" ||
  (el.tag === "input" && ["submit", "button", "reset"].includes(el.attrs.get("type") ?? ""));

/** The lights `<penumbra-light type>` can be; and those with no place on the page. */
export const LIGHT_TYPES = [
  "directional",
  "point",
  "cursor",
  "overhead",
  "edge",
  "area",
  "spot",
  "tube",
  "beam",
  "ambient",
];
const EVERYWHERE = ["directional", "ambient", "cursor", "overhead", "edge"];
const VALUES: Record<string, readonly string[]> = {
  type: LIGHT_TYPES,
  "start-up": ["fade", "bulb", "neon"],
  when: ["view"],
  along: ["scroll"],
  from: ["top", "right", "bottom", "left"],
  side: ["top", "right", "bottom", "left"],
  shape: ["cone", "straight", "fan", "ray", "half", "ring", "rect"],
  pattern: ["window", "blinds", "leaves", "water"],
};
/** Attributes of two words. HTML ignores capitals, so `startUp` arrives as `startup` and does nothing. */
const DASHED = [
  "start-up",
  "color-end",
  "shadow-color",
  "glare-size",
  "glare-falloff",
  "pulse-period",
  "colors-period",
];

/** An element that is a light: data-light wins over data-backlight (docs/api.md). */
const lightKind = (el: HtmlElement): "light" | "backlight" | null =>
  el.attrs.has("data-light") ? "light" : el.attrs.has("data-backlight") ? "backlight" : null;

/** The inline style declares a background (colour or image) of its own. */
const hasInlineBackground = (el: HtmlElement) =>
  /(^|;)\s*background(-color|-image)?\s*:/i.test(el.attrs.get("style") ?? "");

/** A rule in the page's stylesheets for one of its classes sets a background. */
const hasStyledBackground = (css: string, el: HtmlElement) =>
  (el.attrs.get("class") ?? "")
    .split(/\s+/)
    .filter((c) => /^[\w-]+$/.test(c))
    .some((c) => new RegExp(`\\.${c}(?![\\w-])[^{}]*\\{[^}]*\\bbackground`).test(css));

/** What opens over the page, by its role, its tag or its name: its height is above what it covers. */
const floats = (el: HtmlElement) =>
  el.tag === "dialog" ||
  el.attrs.has("popover") ||
  /^(menu|listbox|tooltip|dialog|alertdialog|alert|status)$/.test(el.attrs.get("role") ?? "") ||
  classesOf(el).some((c) => /^(\w+-)*(menu|dropdown|popover|tooltip|dialog|modal|toast)$/i.test(c));

/** Whether there is text in it, its own or its children's. */
const hasWords = (el: HtmlElement): boolean => el.text !== "" || el.children.some(hasWords);

export const RULES: readonly LintRule[] = [
  {
    id: "depth-off-ladder",
    severity: "error",
    summary: `data-depth (and hover, press) must be a number from ${-DEEPEST} (cut in) to ${DEPTH_RANGE.max} px.`,
    check: ({ doc, at }) => {
      const out: ReturnType<LintRule["check"]> = [];
      for (const el of doc.elements) {
        for (const name of ["data-depth", "data-depth-hover", "data-depth-press"]) {
          const raw = el.attrs.get(name);
          if (raw === undefined || unknown(raw)) continue;
          const z = num(raw);
          if (!inLadder(z)) {
            out.push(
              at(
                el,
                `${name}="${raw}" is ${Number.isFinite(z) ? "outside" : "not on"} ${-DEEPEST} to ${DEPTH_RANGE.max} px ladder` +
                  (Number.isFinite(z) && z > DEPTH_RANGE.max
                    ? "; past ~40 px an element looks like it is flying (dialogs sit at 24–32)."
                    : z < 0
                      ? "; so deep a hole is all shadow (a field is cut in 3–5, a tray 8)."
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
        // A menu on a bar and the letters of a heading on a panel are that high above it.
        if (!parent || floats(el) || el.attrs.get("data-depth-shape") === "text") return [];
        const z = depth(el);
        const pz = depth(parent);
        // Low parents (a 2 px sidebar holding 8 px cards) are a normal pattern.
        if (!Number.isFinite(z) || !Number.isFinite(pz) || pz < 4 || z < pz) return [];
        return [
          at(
            el,
            `data-depth="${z}" inside ${describe(parent)} at ${pz} puts it ${absolute(el)} px above the page. ` +
              (z > pz
                ? `If ${z} was meant as its height above the page, write ${z - pz}; an element inside a card usually takes 2–4.`
                : `If it was meant to be as high as that, leave data-depth out; an element that stands on a card usually takes 2–4.`),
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
    severity: "warning",
    summary: `At most ${MAX_LIGHTS} lights are drawn at once, those whose light reaches the screen, the app's own first.`,
    check: ({ doc, options, at }) => {
      // Lights in the markup are the scene's own: they come first.
      const lights = [
        ...doc.elements.filter((el) => el.tag === "penumbra-light" && !el.attrs.has("off")),
        ...doc.elements.filter((el) => lightKind(el) !== null),
      ];
      const room = Math.max(MAX_LIGHTS - options.sceneLights, 0);
      return lights
        .slice(room)
        .map((el, k) =>
          at(
            el,
            `element light ${room + k + 1} of ${lights.length}: with ${options.sceneLights} scene light(s), ${room} can be drawn at once, those near the screen; if they are all on one screen, this one won't shine.`,
          ),
        );
    },
  },
  {
    id: "light-attributes",
    severity: "error",
    summary:
      "A <penumbra-light> takes a light's fields as attributes, with dashes; an unknown type or value is ignored or puts it out.",
    check: ({ doc, at }) =>
      doc.elements
        .filter((el) => el.tag === "penumbra-light")
        .flatMap((el) => {
          const out: ReturnType<LintRule["check"]> = [];
          for (const [name, known] of Object.entries(VALUES)) {
            const value = el.attrs.get(name);
            if (value !== undefined && !unknown(value) && !known.includes(value))
              out.push(at(el, `${name}="${value}" isn't one of ${known.join(", ")}.`));
          }
          for (const name of el.attrs.keys()) {
            const meant = DASHED.find((d) => d.replace("-", "") === name.toLowerCase());
            if (meant) out.push(at(el, `write ${meant}, not ${name}: HTML has no capitals.`));
          }
          const type = el.attrs.get("type") ?? "point";
          if (el.attrs.has("when") && EVERYWHERE.includes(type))
            out.push({
              ...at(
                el,
                `when="view" does nothing on a light that belongs to no element (${type}).`,
              ),
              severity: "warning",
            });
          if (el.attrs.has("delay") && !el.attrs.has("start-up"))
            out.push({
              ...at(el, "delay does nothing without a start-up."),
              severity: "warning",
            });
          const part = [...el.attrs.keys()].find((name) => name.startsWith("pattern-"));
          if (part && !el.attrs.has("pattern") && !el.attrs.has("pattern-outline"))
            out.push({
              ...at(
                el,
                `${part} does nothing without a pattern (${VALUES.pattern?.join(", ")}) or a pattern-outline.`,
              ),
              severity: "warning",
            });
          return out;
        }),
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
    check: ({ lit, depth, css, at }) =>
      lit
        .filter(
          (el) =>
            TEXT_TAGS.has(el.tag) &&
            Math.abs(depth(el)) > 0 &&
            // A knob, a bulb, a switch's track: a shape that happens to be a span.
            hasWords(el) &&
            // A label round its control is a row with a face, not a word.
            !(el.tag === "label" && el.children.some((c) => FIELD_TAGS.has(c.tag))) &&
            !el.attrs.has("data-depth-shape") &&
            el.attrs.get("role") !== "button" &&
            !hasInlineBackground(el) &&
            !classesOf(el).some((c) => BACKGROUND_CLASS.test(c)) &&
            !hasStyledBackground(css, el),
        )
        .map((el) => ({
          ...at(
            el,
            `a ${el.tag} casts a rectangle, not its letters. Remove data-depth, use data-depth-shape="text" (large headings), or data-depth-text to emboss it; ignore this if its CSS gives it a background (a chip).`,
          ),
          // Its CSS may be in another file, where this can't look.
          ...(el.attrs.get("class") ? { severity: "info" as const } : {}),
        })),
  },
  {
    id: "field-depth",
    severity: "info",
    summary: "Form fields sit in the surface: flat, or cut into it (data-depth below 0).",
    check: ({ lit, depth, at }) =>
      lit
        .filter(
          (el) =>
            (FIELD_TAGS.has(el.tag) || FIELD_PARTS.test(el.tag)) &&
            !isInteractive(el) &&
            depth(el) > 0,
        )
        .map((el) =>
          at(
            el,
            'a raised field reads as a button; leave it flat, or cut it in (data-depth="-4", a little darker than its card).',
          ),
        ),
  },
  {
    id: "inline-box-shadow",
    severity: "warning",
    summary:
      "A box-shadow on a lit element doubles its shadow with WebGPU (and wins over the CSS fallback's).",
    check: ({ lit, at }) =>
      lit
        .filter((el) =>
          shadowsIn(el.attrs.get("style") ?? "").some((v) => isSoft(v) || v.includes("var(")),
        )
        .map((el) => at(el, "has an inline box-shadow as well as a data-depth; drop one of them.")),
  },
  {
    id: "shape-without-one",
    severity: "warning",
    summary: "A data-depth-shape that does nothing: an unknown one, or on the wrong element.",
    check: ({ doc, at }) =>
      doc.elements.flatMap((el) => {
        const shape = el.attrs.get("data-depth-shape")?.trim();
        // (A component, or a value worked out by a template: not known here.)
        if (!shape || /[{}$]/.test(shape) || !/^[a-z][a-z0-9]*$/.test(el.tag)) return [];
        if (!["alpha", "text", "frame"].includes(shape))
          return [at(el, `data-depth-shape="${shape}" isn't one: "alpha", "text" or "frame".`)];
        const picture = el.tag === "img" || el.tag === "svg";
        if (shape === "alpha" && !picture)
          return [
            at(
              el,
              `data-depth-shape="alpha" is for an <img> or an inline <svg>: put it, and the data-depth, on that. An icon font takes "text"; a box cut by CSS (clip-path, mask) needs neither.`,
            ),
          ];
        if (shape === "text" && picture)
          return [at(el, `a picture has no letters: data-depth-shape="alpha" casts its shape.`)];
        return [];
      }),
  },
  {
    id: "painted-inset",
    severity: "info",
    summary: "An inset shadow drawn by hand on a lit page: a data-depth below 0 follows the light.",
    check: ({ doc, lit, at }) =>
      lit.length === 0
        ? []
        : doc.elements
            .filter(
              (el) =>
                !el.attrs.has("data-depth") &&
                (classesOf(el).some((c) => /^([\w-]+:)*(shadow-inner|inset-shadow-\w+)$/.test(c)) ||
                  /box-shadow\s*:[^;]*\binset\b/i.test(el.attrs.get("style") ?? "")),
            )
            .map((el) =>
              at(
                el,
                'looks sunken by a shadow of its own, which stays put when the light moves. data-depth="-4" instead cuts it in.',
              ),
            ),
  },
  {
    id: "bevel-value",
    severity: "warning",
    summary:
      "data-bevel is how many px of an edge are round, 1 to 63; it needs a data-depth to be lit.",
    check: ({ doc, at }) =>
      doc.elements.flatMap((el) => {
        const raw = el.attrs.get("data-bevel");
        if (raw === undefined) return [];
        const px = num(raw);
        if (!unknown(raw) && !(px >= 0 && px <= 63))
          return [at(el, `data-bevel="${raw}" isn't a number of px from 1 to 63.`)];
        return el.attrs.has("data-depth") || isComponent(doc.source, el)
          ? []
          : [at(el, "has a data-bevel but no data-depth, so nothing lights its edge.")];
      }),
  },
  {
    id: "texture-name",
    severity: "warning",
    summary:
      "data-texture is one of linen, leather, hammered, ribbed, plaster, with fine or coarse.",
    check: ({ lit, at }) =>
      lit.flatMap((el) => {
        const raw = el.attrs.get("data-texture");
        if (raw === undefined || unknown(raw)) return [];
        const words = raw.trim().split(/\s+/);
        const known = words.filter((w) => TEXTURE_NAMES.includes(w)).length === 1;
        return known && words.every((w) => TEXTURE_NAMES.includes(w) || /^(fine|coarse)$/.test(w))
          ? []
          : [
              at(
                el,
                `data-texture="${raw}" isn't one of ${TEXTURE_NAMES.join(", ")} (with fine or coarse).`,
              ),
            ];
      }),
  },
  {
    id: "text-on-texture",
    severity: "info",
    summary: "Long text on a textured surface: the grain runs through its letters.",
    check: ({ lit, doc, at }) =>
      doc.elements.flatMap((el) => {
        if (!/^(p|li|td|blockquote)$/.test(el.tag) || el.text.length < 90) return [];
        // The surface it is on: the nearest lit element round it.
        const on = [...lit].reverse().find((l) => l === el || within(el, l));
        return on?.attrs.has("data-texture")
          ? [
              at(
                el,
                `is ${el.text.length} letters long, on ${on.attrs.get("data-texture")}. Put it on a smooth element on top of that, or keep it to a line.`,
              ),
            ]
          : [];
      }),
  },
  {
    id: "too-many-levels",
    severity: "info",
    summary:
      "Depth reads as hierarchy: three or four distinct heights of surfaces per screen; more reads as noise.",
    check: ({ lit, absolute, depth, litParent, options }) => {
      // The page's surfaces. What is on a card counts from the card, and controls
      // and what opens over the page have heights of their own (the skill's table).
      const surfaces = lit.filter((el) => {
        const parent = litParent(el);
        return (
          depth(el) > 0 && !isInteractive(el) && !floats(el) && !(parent && depth(parent) >= 4)
        );
      });
      const levels = new Set(surfaces.map(absolute));
      if (levels.size <= options.maxLevels) return [];
      return [
        {
          line: 0,
          element: "(page)",
          message: `${levels.size} distinct heights of surfaces on the page (${[...levels].sort((a, b) => a - b).join(", ")}); siblings of one kind should share one.`,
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
  // Lazy lighting: nothing is broken, but it is what comes out when nobody
  // chose. Each names the choice that is missing.
  {
    id: "one-height",
    severity: "warning",
    summary: "Six or more lit elements all at one height: raised, but nothing leads.",
    check: ({ lit, depth, absolute }) => {
      const raised = lit.filter((el) => depth(el) > 0);
      if (raised.length < 6 || new Set(raised.map(absolute)).size > 1) return [];
      return [
        page(
          `all ${raised.length} lit elements sit at ${absolute(raised[0] as HtmlElement)} px. Raise the one the page is about (14–26) or put the rest back on the page.`,
        ),
      ];
    },
  },
  {
    id: "glow-everywhere",
    severity: "warning",
    summary: "More than two glowing elements: glow says 'look here' and can only say it once.",
    check: ({ doc }) => {
      const n = doc.elements.filter(glowColor).length;
      return n > 2
        ? [
            page(
              `${n} elements glow (emissive, data-light or data-backlight). Keep the one that is on, live or the way in.`,
            ),
          ]
        : [];
    },
  },
  {
    id: "glass-everywhere",
    severity: "warning",
    summary: "Most lit elements are glass: glass needs something solid behind it to be glass.",
    check: ({ lit }) => {
      const n = lit.filter((el) =>
        /^(glass|frosted)$/.test(el.attrs.get("data-material") ?? ""),
      ).length;
      return n >= 4 && n > lit.length / 2
        ? [
            page(
              `${n} of ${lit.length} lit elements are glass or frosted. Keep it for what floats over content (a menu, a dialog, a toolbar).`,
            ),
          ]
        : [];
    },
  },
  {
    id: "material-soup",
    severity: "warning",
    summary: "More than four materials on one page: a sample card, not a room.",
    check: ({ lit }) => {
      const kinds = new Set(
        lit.map((el) => el.attrs.get("data-material") || "matte").filter((m) => !unknown(m)),
      );
      return kinds.size > 4
        ? [
            page(
              `${kinds.size} materials (${[...kinds].sort().join(", ")}). Two or three, with one of them for the hero alone.`,
            ),
          ]
        : [];
    },
  },
  {
    id: "purple-glow",
    severity: "info",
    summary: "Violet glow is the default look of generated pages.",
    check: ({ doc, at }) =>
      doc.elements.flatMap((el) => {
        const color = glowColor(el);
        if (!color?.startsWith("#")) return [];
        const { hue, saturation } = hueOf(color);
        return saturation > 0.4 && hue >= 244 && hue <= 292
          ? [
              at(
                el,
                `glows ${color}. If violet isn't the brand's colour, choose one with a source: a lamp, a sign, a status.`,
              ),
            ]
          : [];
      }),
  },
  {
    id: "class-shadow",
    severity: "warning",
    summary:
      "A shadow class (Tailwind's shadow-lg), or a box-shadow in the page's CSS, on a lit element: two shadows, and one of them ignores the light.",
    check: ({ doc, lit, depth, at, css }) =>
      lit.flatMap((el) => {
        const own = classesOf(el).find((c) => SHADOW_CLASS.test(c));
        // In the page's stylesheets. (A height from a variable counts: it isn't 0.)
        const styled =
          depth(el) !== 0 &&
          !own &&
          classesOf(el).find((c) => shadowsIn(declarationsOf(css, c)).some(isSoft));
        const prop = isComponent(doc.source, el) && ownElevation(el);
        const unasked =
          isComponent(doc.source, el) && depth(el) > 0 && muiElevation(doc.source, el);
        if (unasked)
          return [
            at(
              el,
              `Material UI draws a shadow of its own on it unless told not to, beside the one its data-depth casts. Add ${unasked}.`,
            ),
          ];
        if (prop && depth(el) > 0)
          return [
            at(
              el,
              `${prop} draws the library's own shadow beside the one its data-depth casts. Take it off: ${prop.startsWith("shadow") ? 'shadow="none"' : "elevation={0}"}.`,
            ),
          ];
        if (styled)
          return [
            at(
              el,
              `.${styled} has a box-shadow in the page's CSS beside the one its data-depth casts, and without WebGPU instead of it. Take it off.`,
            ),
          ];
        return own && depth(el) !== 0
          ? [
              at(
                el,
                `the class ${own} draws a shadow beside the one its data-depth casts, and without WebGPU instead of it. Take it off.`,
              ),
            ]
          : [];
      }),
  },
  {
    id: "cut-shadow",
    severity: "warning",
    summary:
      "A row that scrolls sideways cuts its cards' shadows off in a straight line, unless it has padding for them.",
    check: ({ lit, depth, css, at }) => {
      const rows = new Map<HtmlElement, number>();
      for (const el of lit) {
        if (!(depth(el) > 0)) continue;
        let room = hasSpace(el, "m", css);
        for (let p = el.parent; p && !room; p = p.parent) {
          room = hasSpace(p, "p", css);
          if (cutsSideways(p, css)) {
            if (!room) rows.set(p, (rows.get(p) ?? 0) + 1);
            break;
          }
          // (A cell has padding of its own, from some stylesheet.)
          if (p.attrs.has("data-depth") || p.tag === "table") break;
          room ||= hasSpace(p, "m", css);
        }
      }
      return [...rows].map(([row, n]) =>
        at(
          row,
          `scrolls, so it cuts the shadow${n > 1 ? `s of the ${n} raised elements` : " of the raised element"} in it off at its top and bottom. Give it room there and take it back outside: padding-block: 24px; margin-block: -24px (Tailwind: -my-6 py-6).`,
        ),
      );
    },
  },
  {
    id: "unlit-dialog",
    severity: "warning",
    summary:
      "A dialog or popover is above the lighting unless it has a data-depth itself: what is on it stays unlit.",
    check: ({ doc, lit, at }) =>
      doc.elements
        .filter(
          (el) =>
            (/^(\w+-)?dialog$/.test(el.tag) || el.attrs.has("popover")) &&
            !el.attrs.has("data-depth") &&
            // (A library's <Dialog> is no <dialog>: the engine lights its panel.)
            !isComponent(doc.source, el) &&
            lit.some((l) => within(l, el)),
        )
        .map((el) =>
          at(
            el,
            "has lit elements on it but no data-depth of its own, so they stay unlit. Give it one (24–32 for a dialog, 16 for a popover).",
          ),
        ),
  },
  {
    id: "switch-target",
    severity: "info",
    summary:
      "A light on a switch names a control on the page; one that isn't there leaves the light on.",
    check: ({ doc, at }) => {
      const ids = new Set(doc.elements.flatMap((el) => el.attrs.get("id") ?? []));
      return doc.elements.flatMap((el) => {
        const by =
          el.attrs.get("data-light-switch") ??
          (el.tag === "penumbra-light" ? el.attrs.get("switch") : undefined) ??
          (el.tag === "penumbra-scene" ? el.attrs.get("night-switch") : undefined);
        const missing = (by?.match(/#[\w-]+/g) ?? []).filter((id) => !ids.has(id.slice(1)));
        return missing.length > 0
          ? [
              at(
                el,
                `is switched by ${missing.join(" and ")}, which isn't in this markup; the light stays on until it is there.`,
              ),
            ]
          : [];
      });
    },
  },
  {
    id: "chase-many",
    severity: "info",
    summary: "A light running round an element says that this is the one; two say nothing.",
    check: ({ doc, at }) =>
      doc.elements
        .filter((el) => el.attrs.has("data-light-chase"))
        .slice(1)
        .map((el) =>
          at(el, "is the second with data-light-chase. Keep it for the one that matters most."),
        ),
  },
  {
    id: "live-colours",
    severity: "info",
    summary:
      "Live colours are for one thing on a page, slow behind words, and need a light to be on.",
    check: ({ doc, at }) => {
      const all = doc.elements.flatMap((el) => {
        const own = el.attrs.get("data-light-colors");
        const said = own ?? (el.tag === "penumbra-light" ? el.attrs.get("colors") : undefined);
        if (said === undefined) return [];
        const seconds =
          own === undefined ? el.attrs.get("colors-period") : /\s([\d.]+)s?\s*$/.exec(own)?.[1];
        return [{ el, own: own !== undefined, period: num(seconds ?? "12") }];
      });
      const out: ReturnType<LintRule["check"]> = [];
      let element = false;
      for (const { el, own, period } of all) {
        if (own && !el.attrs.has("data-light") && !el.attrs.has("data-backlight"))
          out.push({
            ...at(
              el,
              "has data-light-colors but no data-light or data-backlight: there is no light to colour.",
            ),
            severity: "warning",
          });
        if (period < LIVE_LEAST)
          out.push({
            ...at(
              el,
              `goes through its colours in ${period} s: 10 or more reads as alive, this as a disco.`,
            ),
            severity: "warning",
          });
        if (own && element)
          out.push(
            at(el, "is the second with data-light-colors. Keep it for the one that matters most."),
          );
        element ||= own;
      }
      return out;
    },
  },
];

/** Its classes, as HTML and as JSX write them. */
const classesOf = (el: HtmlElement) =>
  (el.attrs.get("class") ?? el.attrs.get("classname") ?? "").split(/\s+/);
/** Whether it is a component (<Dialog>, <Card>), not an element of the page. */
const isComponent = (source: string, el: HtmlElement) =>
  /^<[A-Z]/.test(source.slice(el.start, el.start + 2));
/** A component's own shadow, as Material UI (elevation) and Mantine (shadow) ask for it. */
const ownElevation = (el: HtmlElement) => {
  const elevation = el.attrs.get("elevation")?.replace(/[{}]/g, "");
  if (Number(elevation) > 0) return `elevation={${elevation}}`;
  const shadow = el.attrs.get("shadow");
  return shadow && /^(xs|sm|md|lg|xl)$/.test(shadow) ? `shadow="${shadow}"` : null;
};
/**
 * What takes off the shadow Material UI draws unasked: on its papers, cards
 * and bars (elevation 1 to 4), and on contained buttons. Told by the import.
 */
const muiElevation = (source: string, el: HtmlElement) => {
  if (!/from\s*["']@mui\/material/.test(source)) return null;
  const has = (name: string) => el.attrs.has(name);
  if (/^(card|paper|appbar|accordion)$/.test(el.tag))
    return has("elevation") || el.attrs.get("variant") === "outlined" ? null : "elevation={0}";
  if (el.tag === "button")
    return el.attrs.get("variant") === "contained" && !has("disableelevation")
      ? "disableElevation"
      : null;
  return null;
};
/** bg-white, dark:bg-zinc-900, bg-[#eee]: a face of its own. Not how one is laid out (bg-cover). */
const BACKGROUND_CLASS =
  /^([\w-]+:)*bg-(?!(transparent|none|cover|contain|auto|fixed|local|scroll|center|top|right|bottom|left|repeat|no-repeat|clip|origin|blend|opacity)\b)/;
/** shadow, shadow-lg, dark:shadow-xl…; not a shadow's colour, nor shadow-none. */
const SHADOW_CLASS = /^([\w-]+:)*shadow(-(2xs|xs|sm|md|lg|xl|2xl|inner))?$/;
/** What the page's CSS says of a class itself: `.a .card, .b { … }`, not `.card h2` or `.card:hover`. */
const declarationsOf = (css: string, name: string) =>
  /^[\w-]+$/.test(name)
    ? [...css.matchAll(new RegExp(`\\.${name}\\s*(?:,[^{}]*)?\\{([^{}]*)\\}`, "g"))]
        .map((m) => m[1])
        .join(";")
    : "";
/** Whether a box-shadow is soft: one with a blur, not a ring or an inset. */
const isSoft = (shadow: string) =>
  shadow
    .replace(/!.*/, "")
    .split(/,(?![^(]*\))/)
    .some(
      (layer) =>
        !/\binset\b/.test(layer) &&
        /^\s*(-?[\d.]+\w*\s+){2}(?!0(px)?\s)[\d.]+\w*(\s|$)/.test(layer),
    );
/** The box-shadows in a style attribute, or in declarations. */
const shadowsIn = (style: string) =>
  [...style.matchAll(/(?:^|[;\s])box-shadow\s*:([^;]*)/gi)].map((m) => m[1] ?? "");
/** Whether it has padding ("p") or a margin ("m") at its top or bottom, by class or style. */
const hasSpace = (el: HtmlElement, kind: "p" | "m", css: string) => {
  const classes = classesOf(el);
  const style = [el.attrs.get("style") ?? "", ...classes.map((c) => declarationsOf(css, c))];
  const name = kind === "p" ? "padding" : "margin";
  return (
    classes.some((c) => new RegExp(`^([\\w-]+:)*${kind}[ytb]?-(?!0$)`).test(c)) ||
    new RegExp(`${name}(-top|-bottom|-block)?\\s*:(?!\\s*0(px)?(\\s|;|$))`).test(style.join(";"))
  );
};
/** Whether it scrolls sideways, or is a carousel's window: it shows nothing outside its box. */
const cutsSideways = (el: HtmlElement, css: string) => {
  const classes = classesOf(el);
  const style = [el.attrs.get("style") ?? "", ...classes.map((c) => declarationsOf(css, c))];
  return (
    classes.some((c) => /^([\w-]+:)*overflow-x-(auto|scroll)$/.test(c)) ||
    /overflow-x\s*:\s*(auto|scroll)/.test(style.join(";")) ||
    (classes.some((c) => /carousel|embla|swiper/i.test(c)) &&
      (classes.includes("overflow-hidden") || /overflow\s*:\s*(hidden|clip)/.test(style.join(";"))))
  );
};
const within = (el: HtmlElement, box: HtmlElement) => {
  for (let p = el.parent; p; p = p.parent) if (p === box) return true;
  return false;
};

/** A finding about the whole page. */
function page(message: string): Omit<Finding, "rule" | "severity"> {
  return { line: 0, element: "(page)", message };
}

/** The colour an element glows in ("" if it doesn't say), or null if it doesn't glow. */
function glowColor(el: HtmlElement): string | null {
  const a = el.attrs;
  if (a.has("data-light")) return a.get("data-light") ?? "";
  if (a.has("data-backlight")) return a.get("data-backlight") ?? "";
  if (a.get("data-material") === "emissive") return a.get("data-emission") ?? "";
  return null;
}

/** Just after the brace that closes the one at `at`, or -1. Braces in strings don't count. */
function braceEnd(source: string, at: number): number {
  let deep = 0;
  for (let i = at; i < source.length; i++) {
    const c = source[i];
    if (c === "{") deep++;
    else if (c === "}" && --deep === 0) return i + 1;
    else if (c === "`") {
      for (i++; i < source.length && source[i] !== "`"; i++) {
        if (source[i] === "\\") i++;
        else if (source.startsWith("${", i)) {
          const end = braceEnd(source, i + 1);
          if (end < 0) return -1;
          i = end - 1;
        }
      }
    } else if ((c === '"' || c === "'") && !/\w/.test(source[i - 1] ?? "")) {
      // (After a letter it is an apostrophe, in the text of an element.)
      const string = /^(["'])(?:\\.|(?!\1)[^\\\n])*\1/.exec(source.slice(i, i + 2000));
      if (string) i += string[0].length - 1;
    }
  }
  return -1;
}

/** Vue's `:data-depth`, `v-bind:data-depth.attr` (and Alpine's `x-bind:`): its value is code. */
const BOUND = /^(?:[vx]-bind)?:([\w-]+)(\.[\w.]+)?$/;

/** `<Depth>`'s props as the attributes it renders; React's className, and what Vue binds. */
function attributeOf(tag: string, written: string): string {
  const name = written.replace(BOUND, "$1");
  if (name === "className") return "class";
  if (tag !== "Depth") return name;
  if (name === "z") return "data-depth";
  if (/^(hover|press)$/.test(name)) return `data-depth-${name}`;
  if (/^(material|emission|light|backlight)$/.test(name)) return `data-${name}`;
  const light = /^light(Hover|Start|Switch|Chase|Colors)$/.exec(name)?.[1];
  return light ? `data-light-${light.toLowerCase()}` : name;
}

/** The value of `name={code}`: what it says if it is plain, else the code, in its braces. */
function saidBy(name: string, code: string): string {
  const plain =
    /^\s*(-?[\d.]+)\s*$/.exec(code)?.[1] ?? /^\s*(["'`])([^"'`{}\n]*)\1\s*$/.exec(code)?.[2];
  if (plain !== undefined) return plain;
  if (name === "style") {
    // { boxShadow: "0 1px 2px #0003", padding } as a style attribute has it.
    const said = [...code.matchAll(/([a-zA-Z]+)["']?\s*:\s*(?:(["'`])(.*?)\2|([^,}\n]+))/g)].map(
      ([, key = "", , text, other]) =>
        `${key.replace(/[A-Z]/g, "-$&").toLowerCase()}: ${text ?? other}`,
    );
    return said.join("; ").replace(/"/g, "'") + code.replace(/[^\n]/g, "");
  }
  if (name !== "class") return `{${code.replace(/"/g, "'")}}`;
  // cn("card", open && "wide", { on: x }), styles.card: every class it can have.
  // (What a value is compared with is none: kind === "shadow".)
  const classes = [
    ...code
      .replace(/[!=]==?\s*(["']).*?\1/g, "")
      .matchAll(
        /(["'])(.*?)\1|`([^`]*)`|[{,]\s*([\w-]+)\s*:|(?:\bs|\b\w*(?:styles?|css|classes))\.(\w+)/gi,
      ),
  ].map((m) => m[2] ?? m[3] ?? m[4] ?? m[5] ?? "");
  const words = (classes.length ? classes.join(" ") : code).replace(/[\s"'`{}()$,?.]+/g, " ");
  return words.trim() + code.replace(/[^\n]/g, "");
}

/**
 * JSX, Vue and Svelte markup as the HTML the rules read: `data-depth={8}`
 * and `data-material={"glass"}` lose their braces, any other expression is
 * quoted (the `>` of an arrow function doesn't end the tag), elements in one
 * (`render={() => <Input />}`) go inside the tag, and the bindings'
 * `<Depth z={8} material="glass">` becomes the attributes it renders. Vue's
 * `:data-depth="8"` is read like the braces, and so is `:class`. Every
 * start tag keeps its line, so findings point at the right one.
 */
export function readableMarkup(source: string): string {
  let out = "";
  let i = 0;
  while (i < source.length) {
    const next = source.indexOf("<", i);
    if (next < 0) break;
    out += source.slice(i, next);
    i = next;
    const tag = readTag(source, i);
    // (A comment, or a tag whose content isn't markup, goes over as it is.)
    const raw = tag?.open && /^(script|style)$/i.exec(tag.name)?.[0];
    const closing = source.startsWith("<!--", i) ? "-->" : raw && `</${raw}`;
    if (closing) {
      const end = source.indexOf(closing, i);
      out += source.slice(i, end < 0 ? source.length : end);
      i = end < 0 ? source.length : end;
      if (closing === "-->") out += source.slice(i, ++i);
    } else {
      // (`a <b)` and `Map<K, V>` are no tags: with a space after it, `<` is text.)
      const code = !tag && /^<[a-zA-Z][\w.:-]*[^\w.:\-\s/>]/.test(source.slice(i, i + 100));
      out += tag ? tag.text : code ? "< " : "<";
      i = tag ? tag.end : i + 1;
    }
  }
  return out + source.slice(i);
}

/** What Svelte's `class:own` or `style:own` says, as an attribute. */
const svelteSays = (kind: string, own = "", value: string) =>
  kind === "class" ? `class="${own}"` : `style="${own}: ${value.replace(/"/g, "'")}"`;

/** The start tag at `at` as HTML has it, or null if it isn't one (`a <b`, `Map<K, V>`). */
function readTag(source: string, at: number) {
  const name = /^<([a-zA-Z][\w.:-]*)(?=[\s/>])/.exec(source.slice(at, at + 100))?.[1];
  if (!name) return null;
  let text = `<${name}`;
  // Elements found in an attribute, and from there on the line breaks: they come after the tag.
  let inner: string | null = null;
  const add = (s: string) => {
    text += inner === null ? s : s.replace(/\n/g, " ");
    if (inner !== null) inner += s.replace(/[^\n]/g, "");
  };
  let i = at + text.length;
  while (i < source.length) {
    const c = source[i] ?? "";
    if (c === ">" || source.startsWith("/>", i)) {
      const open = c === ">";
      if (inner === null) text += open ? ">" : "/>";
      else text += `>${inner}${open ? "" : `</${name}>`}`;
      return { name, open, text, end: i + (open ? 1 : 2) };
    }
    if (/\s|\//.test(c)) {
      add(c);
      i++;
      continue;
    }
    if (c === "{") {
      // {...props}, {/* a comment */}: nothing to read.
      const end = braceEnd(source, i);
      if (end < 0) return null;
      add(source.slice(i, end).replace(/[^\n]/g, " "));
      i = end;
      continue;
    }
    const [said = "", word = "", equals] =
      /^([^\s=/>{<;]+)(\s*=\s*(?!>))?/.exec(source.slice(i, i + 500)) ?? [];
    if (!said) return null;
    const attribute = attributeOf(name, word);
    i += said.length;
    // Svelte's `class:card={open}` and `style:box-shadow="…"`: one class, one declaration.
    const [, kind, own] = /^(class|style):([\w-]+)$/.exec(word) ?? [];
    if (!equals) {
      if (kind === "class") {
        add(`class="${own}"`);
        continue;
      }
      // (Vue's `:data-depth` alone is the variable of that name.)
      add(BOUND.test(word) ? `${attribute}="{}"` : attribute);
      continue;
    }
    const q = source[i];
    if (q === "{") {
      const end = braceEnd(source, i);
      if (end < 0) return null;
      const code = source.slice(i + 1, end - 1);
      if (kind) add(`${svelteSays(kind, own, saidBy("", code))}${code.replace(/[^\n]/g, "")}`);
      // (An element, not a type: ChangeEvent<HTMLInputElement>.)
      else if (/(^|[^\w.])<[a-zA-Z][\w.:-]*[\s/>]/.test(code)) {
        add(`${attribute}="{}"`);
        inner = (inner ?? "") + readableMarkup(code);
      } else add(`${attribute}="${saidBy(attribute, code)}"`);
      i = end;
    } else {
      const quoted = q === '"' || q === "'";
      const end = quoted ? source.indexOf(q, i + 1) + 1 : i + source.slice(i).search(/[\s>]|$/);
      if (end <= 0) return null;
      const value = source.slice(i, end);
      const code = quoted ? value.slice(1, -1) : value;
      if (kind) add(svelteSays(kind, own, code));
      else add(`${attribute}=${BOUND.test(word) ? `"${saidBy(attribute, code)}"` : value}`);
      i = end;
    }
  }
  return null;
}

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
  const own = [...html.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)].map((m) => m[1] ?? "");
  const css = [...own, opts.css].map(flatRules).join("\n");
  const ctx: LintContext = { doc, lit, depth, litParent, absolute, options: opts, css, at };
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
