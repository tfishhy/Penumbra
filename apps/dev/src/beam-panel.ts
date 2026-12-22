import type { BeamLight, BeamShape, LightInput } from "penumbra-light";

// The light lab's panel for a beam: its shape, every setting as a slider,
// and the code that draws the same light.

const SHAPES: [BeamShape | "outline", string][] = [
  ["cone", "Cone"],
  ["straight", "Straight"],
  ["fan", "Fan"],
  ["ray", "Ray"],
  ["half", "Half circle"],
  ["ring", "Ring"],
  ["rect", "Rectangle"],
  ["outline", "Your own (SVG path)"],
];
/** The second colour a beam gets first. */
const SECOND = "#ff3f8a";
const STAR =
  "M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01z";

type Setting = keyof BeamLight;
/** [field, label, least, most, step, only for these shapes] */
const SETTINGS: [Setting, string, number, number, number, string[]?][] = [
  ["x", "Across the page", 0, 1280, 1],
  ["y", "Down the page", 0, 800, 1],
  ["angle", "Direction", 0, 360, 1],
  ["opening", "Width", 1, 900, 1],
  ["length", "Length", 10, 900, 1, ["half", "ring", "rect"]],
  ["thickness", "Thickness", 2, 200, 1, ["ring"]],
  ["corner", "Corners", 0, 200, 1, ["rect"]],
  ["spread", "Spread", 0, 170, 1],
  ["radius", "Reach (0: no end)", 0, 1600, 10],
  ["feather", "Soft edges", 0, 1, 0.01],
  ["intensity", "Brightness", 0, 2, 0.01],
  ["strength", "Shade beside it", 0, 0.9, 0.01],
  ["temperature", "Colour, kelvin", 1800, 10000, 100],
  ["haze", "Seen in the air", 0, 1, 0.01],
  ["glare", "Glow at the opening", 0, 1, 0.01],
  ["glareSize", "How wide it glows", 10, 400, 5],
  ["glareFalloff", "How fast it fades", 0.5, 8, 0.1],
  ["height", "Height above the page", 20, 800, 10],
  ["size", "Soft shadows", 0, 100, 1],
];
/** What a setting is before it is set, where the library has no number for it. */
const UNSET: Partial<Record<Setting, (l: Partial<BeamLight>) => number>> = {
  length: (l) => (l.shape === "half" ? (l.opening ?? 0) / 2 : (l.opening ?? 0)),
  thickness: (l) => (l.opening ?? 0) / 8,
  corner: () => 16,
  temperature: () => 6500,
  haze: () => 0,
  glare: () => 0,
  glareSize: (l) => 40 + 5 * Math.max((l.size ?? 0) / 2, 6),
  glareFalloff: () => 3,
};

/** The code for a light, as someone would write it. */
export function beamCode(light: LightInput): string {
  const dark = document.documentElement.dataset.theme === "dark"; // the lab's sky
  const fields = Object.entries(light)
    .filter(([, v]) => v !== undefined)
    .map(([k, v]) => `    ${k}: ${JSON.stringify(v)},`);
  return `scene.setLights([\n  {\n${fields.join("\n")}\n  },\n  { type: "ambient", strength: ${dark ? 0.35 : 0.25} },\n]);`;
}

export function createBeamPanel(
  /** The beam as the scene has it, with its defaults filled in. */
  resolved: () => Partial<BeamLight>,
  onChange: (light: LightInput, change: "shape" | "setting" | "again") => void,
): { show(light: LightInput | null, open: boolean): void } {
  const panel = document.querySelector("#beam-panel") as HTMLDetailsElement;
  const form = panel.querySelector("form") as HTMLFormElement;
  const code = panel.querySelector("code") as HTMLElement;
  const copy = panel.querySelector("button") as HTMLButtonElement;
  let light: Partial<BeamLight> & { type: "beam" } = { type: "beam" };

  const row = (name: string, text: string, control: HTMLElement) => {
    const label = document.createElement("label");
    const span = document.createElement("span");
    span.textContent = text;
    control.setAttribute("name", name);
    label.append(span, control);
    form.append(label);
    return label;
  };
  const shape = document.createElement("select");
  shape.append(...SHAPES.map(([value, text]) => new Option(text, value)));
  row("shape", "Shape", shape);
  const path = document.createElement("input");
  path.spellcheck = false;
  const pathRow = row("outline", "Path", path);
  const sliders = SETTINGS.map(([name, text, min, max, step, only]) => {
    const input = document.createElement("input");
    Object.assign(input, { type: "range", min, max, step });
    const out = document.createElement("output");
    const label = row(name, text, input);
    label.append(out);
    return { name, input, out, label, only };
  });

  // Its second colour, once it has one, and how it comes on.
  const two = Object.assign(document.createElement("input"), { type: "checkbox" });
  row("two", "Two colours", two);
  const end = Object.assign(document.createElement("input"), { type: "color" });
  const endRow = row("colorEnd", "At its far end", end);
  const start = document.createElement("select");
  start.append(
    new Option("At once", ""),
    new Option("Fades in", "fade"),
    new Option("Like a bulb", "bulb"),
    new Option("Like a neon sign", "neon"),
  );
  row("startUp", "Comes on", start);
  const again = Object.assign(document.createElement("button"), {
    type: "button",
    textContent: "Play it again",
  });
  form.append(again);
  again.addEventListener("click", () => onChange(light, "again"));

  /** Puts the light's own settings, or else its shape's defaults, in the controls. */
  const fill = () => {
    const all = resolved();
    shape.value = light.outline ? "outline" : (light.shape ?? "cone");
    pathRow.hidden = !light.outline;
    path.value = typeof light.outline === "string" ? light.outline : "";
    for (const { name, input, out, label, only } of sliders) {
      label.hidden = !!only && !only.includes(shape.value);
      const value = (all[name] as number | undefined) ?? UNSET[name]?.(all) ?? 0;
      input.value = String(value);
      out.value = String(Math.round(Number(input.value) * 100) / 100);
    }
    two.checked = !!light.colorEnd;
    endRow.hidden = !light.colorEnd;
    end.value = light.colorEnd ?? SECOND;
    start.value = light.startUp ?? "";
    again.hidden = !light.startUp;
    code.textContent = beamCode(light);
  };

  form.addEventListener("submit", (e) => e.preventDefault());
  form.addEventListener("input", (e) => {
    const { name, value } = e.target as HTMLInputElement;
    if (name === "shape") {
      // The new shape's own size and reach; where it is, its colour and the
      // rest stay.
      const { opening, spread, radius, height, size, length, ...rest } = light;
      light = { ...rest, shape: value as BeamShape };
      delete light.outline;
      if (value === "outline") {
        delete light.shape;
        light.outline = STAR;
        light.opening = 400;
      }
    } else if (name === "two" || name === "startUp") {
      const { colorEnd: _c, startUp: _s, ...rest } = light;
      const kind = start.value as "" | "fade" | "bulb" | "neon";
      light = {
        ...rest,
        ...(two.checked && { colorEnd: end.value }),
        ...(kind && { startUp: kind }),
      };
    } else {
      const text = name === "outline" || name === "colorEnd";
      light = { ...light, [name]: text ? value : Number(value) };
    }
    onChange(light, name === "shape" ? "shape" : "setting");
    fill();
  });
  copy.addEventListener("click", async () => {
    await navigator.clipboard.writeText(code.textContent ?? "").catch(() => {});
    copy.textContent = "Copied";
    setTimeout(() => {
      copy.textContent = "Copy code";
    }, 1200);
  });

  return {
    show(next, open) {
      panel.hidden = !next;
      if (!next) return;
      if (open) panel.open = true;
      light = { ...next } as typeof light;
      fill();
    },
  };
}
