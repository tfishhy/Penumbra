import {
  type BeamLight,
  createScene,
  type LightInput,
  type PresetName,
  type Quality,
  sunAt,
  type Theme,
} from "penumbra-light";
import "penumbra-light/element"; // <penumbra-light> (e2e: hang.spec.ts)
import { createBeamPanel } from "./beam-panel.ts";

// Light lab: the newest lighting effects on one page.
// URL (also &parallax=0..1 with sun, &materials=1, &lift=1): ?light=cursor|lamp|area|spot|tube|beam|element|sky|backlight|screen|time|candle|rgb|sun|overhead|edge&side=left|right|top|bottom&haze=0..1&theme=dark|light&gradient=0..1 (sky mode) (the toolbar edits them).

type Mode =
  | "cursor"
  | "lamp"
  | "area"
  | "spot"
  | "tube"
  | "beam"
  | "element"
  | "backlight"
  | "screen"
  | "sky"
  | "time"
  | "candle"
  | "rgb"
  | "sun"
  | "overhead"
  | "edge";

const params = new URLSearchParams(location.search);
let mode = (params.get("light") ?? "cursor") as Mode;
let haze = Number(params.get("haze") ?? 0.6);
const side = (params.get("side") ?? "left") as "left" | "right" | "top" | "bottom";
let theme = (params.get("theme") ?? "dark") as Theme;
let lampMoved = false;
let lamp = { x: innerWidth * 0.36, y: innerHeight * 0.42 };

// ?glare=0..1 (roadmap 9.3): every lamp glows where it hangs.
// ?glare=0.8,120,2 also gives the halo's size and falloff.
const [glare = 0, glareSize, glareFalloff] = (params.get("glare") ?? "0").split(",").map(Number);
// ?dust=0..1 (roadmap 10.3): motes in every hazy beam.
const dust = Number(params.get("dust") ?? 0);
// The beam as the panel has it, once it has been used.
let beam: LightInput | null = null;
function lights(): LightInput[] {
  const rig = modeLights();
  return rig.map((l) => ({
    ...l,
    ...(glare > 0 && { glare, ...(glareSize && { glareSize, glareFalloff }) }),
    ...(dust > 0 && { dust }),
  }));
}
function modeLights(): LightInput[] {
  const sky: LightInput = { type: "ambient", strength: theme === "dark" ? 0.35 : 0.25 };
  switch (mode) {
    case "lamp":
      return [
        { type: "point", ...lamp, height: 220, size: 40, radius: 1100, strength: 0.7, haze },
        sky,
      ];
    case "area":
      // A softbox over the same spot as the lamp (click to move it too).
      return [
        { type: "area", ...lamp, width: 360, depth: 140, height: 240, strength: 0.7, haze },
        sky,
      ];
    case "spot":
      // A spotlight hung above the top middle, aimed at the lamp position
      // (click to aim it): a pool of light with hard shadows inside.
      return [
        {
          type: "spot",
          x: innerWidth * 0.5,
          y: innerHeight * 0.08,
          height: 420,
          target: lamp,
          cone: 20,
          strength: 0.75,
          haze,
        },
        sky,
      ];
    case "tube":
      // A magenta neon tube standing between the two glass cards.
      return [
        {
          type: "tube",
          x1: innerWidth * 0.5,
          y1: innerHeight * 0.2,
          x2: innerWidth * 0.5,
          y2: innerHeight * 0.85,
          height: 100,
          size: 6,
          radius: 700,
          strength: 0.6,
          pulse: Number(params.get("pulse") ?? 0),
          haze,
        },
        sky,
      ];
    case "beam":
      // Light leaving an opening near the top and spreading down the page
      // (click to move it). ?beam={"spread":30,…} sets any of its fields, and
      // the panel (beam-panel.ts) edits them.
      if (beam) return [beam, sky];
      return [
        {
          type: "beam",
          ...(lampMoved ? lamp : { x: innerWidth * 0.5, y: innerHeight * 0.1 }),
          temperature: 3200,
          haze,
          ...(params.has("beam")
            ? JSON.parse(params.get("beam") ?? "{}")
            : { opening: 130, spread: 60, radius: 800 }),
        },
        sky,
      ];
    case "element":
    case "backlight":
    case "screen":
      // The orange orb is itself the light (data-light, set below): a dim
      // sun and the sky, so its own light shows.
      return [{ type: "directional", angle: 135, strength: 0.15, intensity: 0.3 }, sky];
    case "sky":
      // Only the sky, brighter toward the top of the screen by ?gradient=
      // (default 1): shadows slide down, undersides darken.
      return [
        {
          type: "ambient",
          strength: theme === "dark" ? 0.5 : 0.45,
          gradient: Number(params.get("gradient") ?? 1),
        },
      ];
    case "time":
      // The sun at ?time= (hours, default 17.5: late afternoon), see sunAt.
      // ?color= overrides the sun's colour (roadmap 23.2's test: warm vs white).
      return [
        {
          type: "directional",
          ...sunAt(Number(params.get("time") ?? 17.5)),
          ...(params.get("color") ? { color: params.get("color") ?? "" } : {}),
          haze,
        },
        sky,
      ];
    case "candle":
      // A warm, low lamp that flickers (click to move it): its light and
      // shadows waver. Still under prefers-reduced-motion.
      return [
        {
          type: "point",
          ...lamp,
          height: 160,
          size: 12,
          radius: 700,
          strength: 0.75,
          // ?color= (roadmap 22.2's test compares warm and white).
          color: params.get("color") ?? "#ffb46b",
          flicker: Number(params.get("flicker") ?? 0.6),
          haze,
        },
        sky,
      ];
    case "rgb": {
      // Red, green and blue lamps around the middle. Each one's shadow takes
      // its light's colour away, so it goes toward the complement (cyan,
      // magenta, yellow): where one light is blocked the other two show.
      const lamp3 = (x: number, y: number, color: string, shadowColor: string): LightInput => ({
        type: "point",
        x: innerWidth * x,
        y: innerHeight * y,
        height: 260,
        size: 16,
        radius: 0,
        strength: 0.9,
        intensity: 0.6,
        color,
        shadowColor,
        haze,
      });
      return [
        lamp3(0.3, 0.85, "#ff2a2a", "#00ffff"),
        lamp3(0.5, 0.05, "#2aff2a", "#ff00ff"),
        lamp3(0.72, 0.85, "#2a5cff", "#ffff00"),
      ];
    }
    case "edge":
      return [{ type: "edge", side, height: 140, size: 90, strength: 0.6, haze }, sky];
    case "overhead":
      return [{ type: "overhead", height: 420, size: 80, radius: 1100, strength: 0.6, haze }, sky];
    case "sun":
      return [
        {
          type: "directional",
          angle: 135,
          elevation: 35,
          softness: 0.3,
          strength: 0.6,
          haze,
          // ?parallax=0..1: perspective (roadmap 4.7).
          parallax: Number(params.get("parallax") ?? 0) || 0,
        },
        sky,
      ];
    default:
      return [
        { type: "directional", angle: 135, strength: 0.25, intensity: 0.4 },
        { type: "cursor", height: 220, size: 40, radius: 900, strength: 0.6, haze },
        sky,
      ];
  }
}

document.documentElement.dataset.theme = theme;
const scene = createScene({
  lights: lights(),
  theme,
  quality: (params.get("quality") ?? "auto") as Quality,
  // ?renderer=css: the CSS fallback (roadmap 7.2: it follows lamps too).
  renderer: (params.get("renderer") ?? "auto") as "auto" | "webgpu" | "css",
  // ?worker: the GPU work in a worker.
  worker: params.has("worker"),
  // ?bounce=0: no bounce light from the orb (for comparisons).
  ...(params.get("bounce") === "0" ? { bounce: false as const } : {}),
  // ?night=0..1 (roadmap 9.2): a room lit only by its lamps.
  ...(params.has("night") ? { night: Number(params.get("night")) } : {}),
  // ?gloss=0..1 (roadmap 13.2): a glossy page reflects what stands on it.
  ...(params.has("gloss") ? { floor: { gloss: Number(params.get("gloss")) } } : {}),
});
(window as unknown as { penumbra: typeof scene }).penumbra = scene;
// ?preset=… (roadmap 5.1): a preset's rig instead of the mode's lights.
const preset = params.get("preset") as PresetName | null;
if (preset) scene.setPreset(preset);

const status = document.querySelector<HTMLOutputElement>("#status");
void scene.ready.then((m) => {
  if (!status) return;
  status.textContent = m === "webgpu" ? "WebGPU" : "No WebGPU: CSS fallback";
  status.dataset.state = "ready";
  status.dataset.mode = m;
});

// In "element" mode the orb shines (data-light with no value: its own
// colour), and three low chips around it show its shadows.
const orb = document.querySelector<HTMLElement>(".orb");
const chips = [
  [340, 560],
  [180, 470],
  [330, 650],
].map(([x, y]) => {
  const chip = document.createElement("div");
  chip.className = "chip";
  chip.dataset.depth = "10";
  chip.style.left = `${x}px`;
  chip.style.top = `${y}px`;
  return chip;
});
// In "backlight" mode (roadmap 12.1) a magenta light hides under the orb
// instead (data-backlight), and the orb is a plain matte disc: a halo
// around it, and the chips' shadows cast away from it.
function showElementLight() {
  const on = mode === "element" || mode === "backlight";
  orb?.toggleAttribute("data-light", mode === "element");
  if (glare > 0) orb?.setAttribute("data-glare", (params.get("glare") ?? "").replaceAll(",", " "));
  if (mode === "backlight") {
    orb?.setAttribute("data-backlight", "#ff3ea5");
    orb?.removeAttribute("data-material");
  } else {
    orb?.removeAttribute("data-backlight");
    orb?.setAttribute("data-material", "emissive");
  }
  for (const chip of chips) {
    if (on && !chip.isConnected) orb?.after(chip);
    if (!on) chip.remove();
  }
}
showElementLight();

// In "screen" mode (roadmap 12.2) a canvas is the light (a bare
// data-light): it shines in the average colour of what it shows, and
// re-samples a few times a second, so repainting it (?screen=#hex, or
// window.paintScreen) changes the room's light.
const screen = document.createElement("canvas");
screen.className = "screen";
screen.width = 160;
screen.height = 100;
screen.dataset.depth = "12";
screen.dataset.light = "";
const paintScreen = (color: string) => {
  const ctx = screen.getContext("2d");
  if (!ctx) return;
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, screen.width, screen.height);
};
paintScreen(params.get("screen") ?? "#2f7bff");
(window as unknown as { paintScreen: typeof paintScreen }).paintScreen = paintScreen;
function showScreen() {
  if (mode === "screen" && !screen.isConnected) orb?.after(screen);
  if (mode !== "screen") screen.remove();
}
showScreen();

// ?materials=1: a strip of material tiles along the bottom (roadmap Phase
// 3), each [material, colour, knobs?]. They share one kraft colour, so each
// one can be compared with the matte tile. The last ones are matte with
// per-element knobs (data-roughness, data-transmission; roadmap 3.9).
const MATERIAL_TILES: [string, string, Record<string, string>?][] = [
  ["matte", "#c8a978"],
  ["paper", "#c8a978"],
  ["gloss", "#c8a978"],
  ["plastic", "#c8a978"],
  ["metal", "#c8a978"],
  ["brushed", "#c8a978"],
  ["chrome", "#c8a978"],
  ["glass", "#c8a978"],
  ["acrylic", "#c8a978"],
  ["velvet", "#c8a978"],
  ["iridescent", "#c8a978"],
  ["translucent", "#c8a978"],
  ["matte", "#c8a978", { roughness: "0.2" }],
  ["matte", "#c8a978", { transmission: "0.6" }],
];
if (params.get("materials") === "1") {
  const strip = document.createElement("div");
  strip.className = "material-strip";
  for (const [material, colour, knobs = {}] of MATERIAL_TILES) {
    const tile = document.createElement("div");
    tile.className = "material-tile";
    tile.dataset.depth = "12";
    tile.dataset.material = material;
    tile.style.background = colour;
    tile.textContent = material;
    if (params.get("lift") === "1") {
      // Roadmap 4.6: rise on hover, sink when pressed.
      tile.dataset.depthHover = "28";
      tile.dataset.depthPress = "3";
    }
    for (const [knob, value] of Object.entries(knobs)) {
      tile.setAttribute(`data-${knob}`, value);
      tile.textContent += ` ${knob.slice(0, 5)} ${value}`;
    }
    strip.append(tile);
  }
  document.body.append(strip);
}

const theBeam = () => (scene.lights.find((l) => l.type === "beam") ?? {}) as Partial<BeamLight>;
const panel = createBeamPanel(theBeam, (light, change) => {
  beam = light;
  if (change === "again") {
    // Out for a frame, so that it comes on.
    scene.setLights(lights().filter((l) => l.type !== "beam"));
    requestAnimationFrame(() => requestAnimationFrame(() => scene.setLights(lights())));
    return;
  }
  // Another shape fades in; a slider's change shows at once.
  scene.setLights(lights(), change === "shape" ? { duration: 300 } : {});
  const url = new URL(location.href);
  url.searchParams.set("beam", JSON.stringify(light));
  history.replaceState(null, "", url);
});
/** Shows the panel in beam mode, on the beam the page is lit by. */
function showPanel(open: boolean) {
  const [shown] = mode === "beam" ? modeLights() : [];
  panel.show(shown ?? null, open);
}
showPanel(params.has("panel"));

function update() {
  showElementLight();
  showScreen();
  document.documentElement.dataset.theme = theme;
  scene.setTheme(theme);
  scene.setLights(lights());
  if (preset) scene.setPreset(preset); // studio, desk-lamp, sunset, neon-night, overcast, gallery
  const url = new URL(location.href);
  url.searchParams.set("light", mode);
  url.searchParams.set("haze", String(haze));
  url.searchParams.set("theme", theme);
  history.replaceState(null, "", url);
}

const form = document.querySelector<HTMLFormElement>("#toolbar");
if (form) {
  const field = (name: string) => form.elements.namedItem(name) as HTMLInputElement;
  field("light").value = mode;
  field("haze").value = String(haze);
  field("theme").value = theme;
  form.addEventListener("input", () => {
    const chosen = field("light").value !== mode;
    mode = field("light").value as Mode;
    if (beam) beam = { ...beam, haze: Number(field("haze").value) };
    haze = Number(field("haze").value);
    theme = field("theme").value as Theme;
    update();
    if (chosen || mode === "beam") showPanel(chosen);
  });
}

addEventListener("click", (e) => {
  if (
    !["lamp", "area", "spot", "candle", "beam"].includes(mode) ||
    (e.target as Element).closest("form, details")
  )
    return;
  lamp = { x: e.pageX, y: e.pageY };
  lampMoved = true;
  if (beam) beam = { ...beam, ...lamp } as LightInput;
  update();
  if (mode === "beam") showPanel(false);
});
