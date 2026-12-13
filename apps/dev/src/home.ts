import { createScene, type LightInput, type Scene, sunAt } from "penumbra-light";

// The product page (home.html): Penumbra's landing page, lit by Penumbra.
// One scene lights the whole page. The compare bar switches the renderer
// (WebGPU, the CSS fallback that browsers without WebGPU get, or off) and
// the mood; the playground puts its own light on the page while you use it
// (mood "play"). Renderer and mood are kept in the URL
// (?renderer=webgpu|css|off&mood=day|lamp|night) so a view can be shared.

type Renderer = "webgpu" | "css" | "off";
type Mood = "day" | "lamp" | "night" | "play";
type Kind = "lamp" | "spot" | "tube" | "candle" | "sun";

const $ = <T extends Element>(s: string) => document.querySelector(s) as T;
const $$ = <T extends Element>(s: string) => [...document.querySelectorAll<T>(s)];

const params = new URLSearchParams(location.search);
const hasWebGPU = "gpu" in navigator;
let renderer: Renderer =
  (params.get("renderer") as Renderer | null) ?? (hasWebGPU ? "webgpu" : "css");
if (renderer === "webgpu" && !hasWebGPU) renderer = "css";
let lastLit: Renderer = renderer === "off" ? (hasWebGPU ? "webgpu" : "css") : renderer;
let mood: Mood = (params.get("mood") as Mood | null) ?? "lamp";
if (mood === "play") mood = "lamp";

// The playground's light.
const play = { kind: "lamp" as Kind, height: 260, size: 30, kelvin: 3200 };

const status = $<HTMLOutputElement>("#status");
let scene: Scene | null = null;

/** A rectangle in document px. */
function rectOf(selector: string) {
  const r = $<HTMLElement>(selector).getBoundingClientRect();
  return { x: r.left + scrollX, y: r.top + scrollY, w: r.width, h: r.height };
}

/** The playground's light, placed over its stage (document px). */
function playLight(): LightInput {
  const s = rectOf("#stage");
  const cx = s.x + s.w / 2;
  const cy = s.y + s.h / 2;
  const { kind, height, size, kelvin } = play;
  switch (kind) {
    case "spot":
      return {
        type: "spot",
        x: s.x + s.w * 0.2,
        y: s.y + 20,
        height,
        target: { x: cx, y: cy },
        cone: 24,
        temperature: kelvin,
      } as LightInput;
    case "tube":
      return {
        type: "tube",
        x1: s.x + 40,
        y1: s.y + 24,
        x2: s.x + s.w - 40,
        y2: s.y + 24,
        height: Math.round(height * 0.45),
        size: Math.max(2, Math.round(size * 0.3)),
        temperature: kelvin,
      } as LightInput;
    case "candle":
      return {
        type: "point",
        x: s.x + s.w * 0.25,
        y: s.y + s.h * 0.7,
        height: Math.round(height * 0.6),
        size: Math.max(4, Math.round(size * 0.4)),
        radius: 900,
        flicker: 0.6,
        temperature: Math.min(kelvin, 2200),
      } as LightInput;
    case "sun":
      return {
        type: "directional",
        angle: 135,
        // Light height reads as the sun's elevation: higher, shorter shadows.
        elevation: Math.round(15 + ((height - 80) / 520) * 55),
        softness: Math.round(size) / 100,
        temperature: kelvin,
      } as LightInput;
    default:
      return {
        type: "point",
        x: s.x + s.w * 0.3,
        y: s.y + 30,
        height,
        size,
        radius: 1100,
        temperature: kelvin,
      } as LightInput;
  }
}

/** Each mood's lights and how dark the room is. */
function moodOf(m: Mood): { lights: LightInput[]; night: number } {
  const d = rectOf(".demo");
  const lamp: LightInput = {
    type: "point",
    x: d.x + d.w * 0.55,
    y: d.y + 20,
    height: 300,
    size: 30,
    // Its reach: the hero and the section after it. Further down the page
    // the sky lights it, and the sticky nav's shadow stays short.
    radius: 900,
    color: "#ffd3a1",
    intensity: 1.2,
  } as LightInput;
  if (m === "day")
    return {
      lights: [
        { type: "directional", ...sunAt(10) },
        { type: "ambient", strength: 0.3 },
      ],
      night: 0,
    };
  if (m === "night")
    return {
      lights: [lamp, { type: "cursor", color: "#ffc98f" }, { type: "ambient", strength: 0.2 }],
      night: 0.8,
    };
  if (m === "play") return { lights: [playLight(), { type: "ambient", strength: 0.28 }], night: 0 };
  // The lamp over the hero, and a gentle sun so the rest of the page keeps
  // its shadows where the lamp doesn't reach.
  return {
    lights: [
      lamp,
      { type: "directional", ...sunAt(10), strength: 0.35 } as LightInput,
      { type: "ambient", strength: 0.3 },
    ],
    night: 0,
  };
}

function show(text: string, state: string) {
  status.textContent = text;
  status.dataset.state = state;
}

/** (Re)start the scene for the chosen renderer; off destroys it. */
function start() {
  scene?.destroy();
  scene = null;
  (window as unknown as { penumbra: Scene | null }).penumbra = null;
  if (renderer === "off") {
    show("Unlit: the plain page", "ready");
    return;
  }
  const { lights, night } = moodOf(mood);
  show("starting…", "starting");
  const next = createScene({ theme: "light", renderer, lights, night, quality: "auto" });
  scene = next;
  (window as unknown as { penumbra: Scene }).penumbra = next;
  void next.ready.then((mode) => {
    if (scene !== next) return;
    show(
      mode === "webgpu" ? "Lit by WebGPU" : mode === "css" ? "Lit by the CSS fallback" : "Unlit",
      "ready",
    );
  });
}

/** A new mood eases in; `instant` for slider drags. */
function applyMood(instant = false) {
  if (!scene) return;
  const { lights, night } = moodOf(mood);
  const ease = instant ? undefined : { duration: 600 };
  scene.setLights(lights, ease);
  scene.setNight(night, ease);
}

function syncButtons() {
  for (const b of $$<HTMLButtonElement>("[data-renderer]")) {
    b.setAttribute("aria-pressed", String(b.dataset.renderer === renderer));
    if (b.dataset.renderer === "webgpu" && !hasWebGPU) {
      b.disabled = true;
      b.title = "This browser has no WebGPU: it gets the CSS fallback.";
    }
  }
  for (const b of $$<HTMLButtonElement>("[data-mood]")) {
    b.setAttribute("aria-pressed", String(b.dataset.mood === mood));
    b.disabled = renderer === "off";
  }
  for (const b of $$<HTMLButtonElement>("[data-kind]"))
    b.setAttribute("aria-pressed", String(b.dataset.kind === play.kind));
  $<HTMLInputElement>("#lit").checked = renderer !== "off";
  const url = new URL(location.href);
  url.searchParams.set("renderer", renderer);
  url.searchParams.set("mood", mood === "play" ? "lamp" : mood);
  history.replaceState(null, "", url);
}

function setRenderer(next: Renderer) {
  if (next === renderer) return;
  renderer = next;
  if (next !== "off") lastLit = next;
  syncButtons();
  start();
}

for (const b of $$<HTMLButtonElement>("[data-renderer]"))
  b.addEventListener("click", () => setRenderer(b.dataset.renderer as Renderer));
$<HTMLInputElement>("#lit").addEventListener("change", (e) =>
  setRenderer((e.target as HTMLInputElement).checked ? lastLit : "off"),
);
for (const b of $$<HTMLButtonElement>("[data-mood]")) {
  b.addEventListener("click", () => {
    const next = b.dataset.mood as Mood;
    if (next === mood) return;
    mood = next;
    syncButtons();
    applyMood();
  });
}

// The playground: its controls light the page with its own light.
const code = $<HTMLPreElement>("#code");
const note = $<HTMLParagraphElement>("#note");
const NOTES: Record<Kind, string> = {
  lamp: "A point light: shadows point away from it and soften with distance. Higher lamps cast shorter shadows.",
  spot: "A spotlight aimed at the card: a cone of light with a soft edge.",
  tube: "A neon tube along the top: shadows stretch straight away from it, not along it.",
  candle: "A low, warm, flickering point light. Its flicker is animated by the engine.",
  sun: "A directional light: every shadow leans the same way. Light height sets the sun's elevation.",
};
function showCode() {
  const light = playLight() as unknown as Record<string, unknown>;
  const depth = $<HTMLElement>("#subject").dataset.depth;
  const round = (v: unknown) =>
    typeof v === "number"
      ? String(Math.round(v * 100) / 100)
      : typeof v === "object" && v
        ? `{ ${Object.entries(v)
            .map(([k, x]) => `${k}: ${Math.round(Number(x))}`)
            .join(", ")} }`
        : JSON.stringify(v);
  const body = Object.entries(light)
    .map(([k, v]) => `    ${k}: ${round(v)},`)
    .join("\n");
  code.textContent = `scene.setLights([\n  {\n${body}\n  },\n  { type: "ambient", strength: 0.28 },\n]);\n\n<article data-depth="${depth}">`;
  note.textContent = NOTES[play.kind];
}
const lightFromPlayground = () => {
  if (mood !== "play") {
    mood = "play";
    syncButtons();
    applyMood();
  } else applyMood(true);
  showCode();
};
for (const b of $$<HTMLButtonElement>("[data-kind]")) {
  b.addEventListener("click", () => {
    play.kind = b.dataset.kind as Kind;
    syncButtons();
    mood = "play";
    applyMood();
    showCode();
  });
}
const sliders: [string, (v: number) => void][] = [
  ["depth", (v) => $<HTMLElement>("#subject").setAttribute("data-depth", String(v))],
  ["height", (v) => (play.height = v)],
  ["size", (v) => (play.size = v)],
  ["temp", (v) => (play.kelvin = v)],
];
for (const [id, set] of sliders) {
  const input = $<HTMLInputElement>(`#s-${id}`);
  const out = $<HTMLOutputElement>(`#o-${id}`);
  input.addEventListener("input", () => {
    out.textContent = input.value;
    set(Number(input.value));
    if (id === "depth") showCode();
    else lightFromPlayground();
  });
}

// Copy buttons in the install steps.
for (const b of $$<HTMLButtonElement>("[data-copy]")) {
  b.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(b.dataset.copy ?? "");
      b.textContent = "Copied";
    } catch {
      b.textContent = "Select it";
    }
    setTimeout(() => (b.textContent = "Copy"), 1500);
  });
}

// The lamp hangs over the hero: follow it when the layout changes width.
let width = innerWidth;
addEventListener("resize", () => {
  if (innerWidth === width) return;
  width = innerWidth;
  if (scene && mood !== "day") scene.setLights(moodOf(mood).lights);
});

syncButtons();
showCode();
start();
