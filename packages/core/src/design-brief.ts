/**
 * The lighting brief: the few decisions a project's `LIGHTING.md` keeps in a
 * form a checker can read, so the next change, by a person or an agent,
 * belongs to the same room. A fenced block in the file, each line optional:
 *
 *   ```penumbra
 *   lights: beam, ambient
 *   heights: 16 hero, 8 card, 4 button
 *   materials: paper, metal
 *   colors: 3000K, #b9c6dc
 *   ```
 *
 * What a line leaves out isn't checked. The words after a height are for
 * people.
 */
import type { DesignOptions, Direction } from "./design-directions.ts";
import { describe, lineOf, parseHtml } from "./design-html.ts";
import type { Finding } from "./design-lint.ts";
import { colorsIn, parseColor } from "./material.ts";

export interface Brief {
  /** Light types, one for each light; "data-light" and "data-backlight" for elements that are lights. */
  lights?: string[];
  heights?: number[];
  materials?: string[];
  /** CSS colours, and colour temperatures as "3000K". */
  colors?: string[];
}

const KEYS = ["lights", "heights", "materials", "colors"] as const;

/** The brief in a LIGHTING.md, or null if it has none. */
export function parseBrief(markdown: string): Brief | null {
  const block = /^```penumbra[^\n]*\n([\s\S]*?)^```/m.exec(markdown)?.[1];
  if (block === undefined) return null;
  const brief: Brief = {};
  for (const line of block.split("\n")) {
    const [, name = "", value = ""] = /^\s*([a-z]+)\s*:\s*(.*?)\s*$/i.exec(line) ?? [];
    const key = KEYS.find((k) => k === name.toLowerCase().replace("colours", "colors"));
    if (!key) continue;
    // Not at the commas inside rgb(…).
    const items = value
      .split(/,(?![^(]*\))/)
      .map((v) => v.trim())
      .filter(Boolean);
    if (key === "heights") brief.heights = items.map(Number.parseFloat).filter(Number.isFinite);
    else brief[key] = items;
  }
  return brief;
}

/** A light's `colorEnd`, if it has two colours. */
const secondOf = (l: object) => (l as { colorEnd?: string }).colorEnd;

/** The block for a scene and its elements, to paste into LIGHTING.md. */
export function writeBrief(options: DesignOptions, elements: Direction["elements"] = {}): string {
  const attributes = Object.entries(elements);
  const lights = options.lights ?? [];
  const unique = (list: (string | undefined)[]) => [...new Set(list.filter((v) => v))] as string[];
  const glows = ["data-light", "data-backlight"];
  const lines = {
    lights: [
      ...lights.map((l) => l.type ?? "directional"),
      ...attributes.flatMap(([, a]) => glows.filter((g) => a[g] !== undefined)),
    ],
    heights: attributes
      .filter(([, a]) => a["data-depth"])
      .map(([role, a]) => `${a["data-depth"]} ${role}`),
    materials: unique(attributes.map(([, a]) => a["data-material"])),
    colors: unique([
      ...lights.flatMap((l) => [l.temperature ? `${l.temperature}K` : l.color, secondOf(l)]),
      ...attributes.flatMap(([, a]) =>
        ["data-emission", ...glows].flatMap((k) => colorsIn(a[k] ?? "")),
      ),
    ]),
  };
  const body = KEYS.filter((k) => lines[k].length).map((k) => `${k}: ${lines[k].join(", ")}`);
  return ["```penumbra", ...body, "```"].join("\n");
}

/** Whether a file sets up a Penumbra scene: only there is `type: "point"` a light. */
const SCENE = /penumbra-light|penumbra-scene|createScene|setLights|DepthProvider/;
const LIGHT =
  /\btype["']?\s*:\s*["'](directional|point|cursor|overhead|edge|area|spot|tube|beam|ambient)["']/g;
/** Two colours nobody would tell apart. */
const same = (a: string, b: string) => {
  const [x, y] = [parseColor(a), parseColor(b)];
  return !!x && !!y && x.every((v, i) => Math.abs(v - (y[i] ?? 0)) < 0.03);
};
const list = (items: readonly (string | number)[]) =>
  items.length > 1
    ? `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`
    : `${items[0] ?? "none"}`;

/**
 * Where a source file (as readableMarkup gives it) leaves its brief: a
 * height, a material or a colour the brief doesn't have, or a light it
 * doesn't, or more of one than it says.
 */
export function checkBrief(source: string, brief: Brief): Finding[] {
  const out: Finding[] = [];
  const found = (rule: string, at: number, element: string, message: string) =>
    out.push({ rule, severity: "warning", line: lineOf(source, at), element, message });
  const counts = new Map<string, number>();
  const light = (type: string, at: number, element: string) => {
    if (!brief.lights) return;
    const n = (counts.get(type) ?? 0) + 1;
    counts.set(type, n);
    const allowed = brief.lights.filter((l) => l === type).length;
    if (n > allowed)
      found(
        "brief-light",
        at,
        element,
        allowed
          ? `One more \`${type}\` light than the brief has (${allowed}). Move that one instead, or change the brief.`
          : `A \`${type}\` light isn't in the brief (it has ${list(brief.lights)}). A second source makes two rooms of one.`,
      );
  };
  const color = (value: string, at: number, element: string) => {
    if (
      !brief.colors ||
      !value ||
      brief.colors.some((c) => c.toLowerCase() === value.toLowerCase() || same(c, value))
    )
      return;
    if (!/k$/i.test(value) && !parseColor(value)) return; // a variable: can't be read here
    found(
      "brief-color",
      at,
      element,
      `Light in ${value}, which isn't in the brief (${list(brief.colors)}).`,
    );
  };

  for (const el of parseHtml(source).elements) {
    const name = describe(el);
    const depth = Number(el.attrs.get("data-depth") || Number.NaN);
    if (brief.heights && Number.isFinite(depth) && !brief.heights.includes(depth))
      found(
        "brief-height",
        el.start,
        name,
        `${depth} px high, and the brief has ${list(brief.heights)}.`,
      );
    const material = el.attrs.get("data-material");
    if (brief.materials && material && material !== "matte" && !brief.materials.includes(material))
      found(
        "brief-material",
        el.start,
        name,
        `\`${material}\`, and the brief has ${list(brief.materials)}.`,
      );
    for (const k of ["data-light", "data-backlight"]) if (el.attrs.has(k)) light(k, el.start, name);
    for (const k of ["data-emission", "data-light", "data-backlight"])
      for (const c of colorsIn(el.attrs.get(k) ?? "")) color(c, el.start, name);
    if (el.tag === "penumbra-light" && !el.attrs.has("off")) {
      light(el.attrs.get("type") ?? "point", el.start, name);
      for (const k of ["color", "color-end"]) color(el.attrs.get(k) ?? "", el.start, name);
      const kelvin = el.attrs.get("temperature");
      if (kelvin) color(`${kelvin}K`, el.start, name);
    }
  }
  if (SCENE.test(source)) {
    const code = source.replace(/\/\*[\s\S]*?\*\/|(?<=^|\s)\/\/[^\n]*/g, (c) =>
      c.replace(/[^\n]/g, " "),
    );
    const at = [...code.matchAll(LIGHT)];
    at.forEach((m, i) => {
      const type = m[1] ?? "";
      light(type, m.index, `${type} light`);
      // The rest of this light: up to the end of its object, or the next one.
      const rest = code.slice(m.index, at[i + 1]?.index ?? m.index + 1200);
      let deep = 1;
      let end = 0;
      while (end < rest.length && deep > 0) {
        if (rest[end] === "{") deep++;
        if (rest[end] === "}") deep--;
        end++;
      }
      const body = rest.slice(0, end);
      for (const c of body.matchAll(/\bcolor(?:End)?["']?\s*:\s*["']([^"']+)["']/g))
        color(c[1] ?? "", m.index + c.index, `${type} light`);
      const k = /\btemperature["']?\s*:\s*(\d+)/.exec(body);
      if (k) color(`${k[1]}K`, m.index + k.index, `${type} light`);
    });
  }
  return out;
}
