import { createScene, type LightInput, type Quality } from "penumbra-light";

// One ordinary site, lit many ways (docs/LIGHTING_SCENARIOS.md). Each
// scenario is only lights and a few scene options, built from Penumbra's
// general tools; the page itself never changes (bar a light or dark theme).
//   ?s=<scenario>  ?off (Penumbra off: the page as it is)  ?quality=…

const params = new URLSearchParams(location.search);
// ?wide: the desktop layout on a phone too (a page wider than the screen,
// roadmap 20.1/21.4).
if (params.has("wide")) document.documentElement.classList.add("wide");
const W = innerWidth;
const H = innerHeight;

interface Scenario {
  label: string;
  theme?: "light" | "dark";
  night?: number;
  grounded?: boolean;
  /** A sky light of this strength: the night's fill, so the dark keeps detail. */
  fill?: number;
  /** The fill's colour (default white). */
  fillColor?: string;
  lights: LightInput[];
}

const SCENARIOS: Record<string, Scenario> = {
  day: {
    label: "Plain daylight",
    lights: [
      { type: "directional", angle: 135, elevation: 50, softness: 0.4, strength: 0.4 },
      { type: "ambient", strength: 0.3 },
    ],
  },
  lamp: {
    label: "Lamp-lit room",
    grounded: true,
    night: 1,
    fill: 0.07,
    fillColor: "#ffc79a",
    lights: [
      {
        type: "point",
        x: W * 0.12,
        y: H * 0.35,
        height: 260,
        size: 40,
        radius: 1800,
        color: "#ffb064",
        intensity: 1.3,
        strength: 0.5,
        glare: 0.3,
        warmth: 0.8,
      },
      {
        type: "point",
        x: W * 0.95,
        y: H * 0.9,
        height: 200,
        size: 30,
        radius: 1000,
        color: "#ffc48a",
        intensity: 0.35,
        strength: 0.3,
        warmth: 0.8,
      },
    ],
  },
  screen: {
    label: "Screen glow",
    theme: "dark",
    night: 1,
    fill: 0.05,
    fillColor: "#9fb8ff",
    lights: [
      {
        type: "area",
        x: W * 0.5,
        y: H - 20,
        width: W * 0.7,
        depth: 60,
        height: 320,
        radius: 1400,
        color: "#b9d4ff",
        intensity: 1.4,
        strength: 0.5,
      },
    ],
  },
  window: {
    label: "Morning window",
    grounded: true,
    lights: [
      {
        type: "edge",
        side: "left",
        offset: 0,
        height: 300,
        size: 60,
        radius: 0,
        color: "#ffe2b0",
        intensity: 0.9,
        strength: 0.55,
        haze: 0.35,
        dust: 0.7,
      },
      { type: "ambient", strength: 0.3 },
    ],
  },
  panes: {
    label: "Sun through a window",
    lights: [
      {
        type: "directional",
        angle: 120,
        elevation: 40,
        softness: 0.02,
        strength: 0.6,
        color: "#ffe6bf",
        intensity: 0.9,
        haze: 0.2,
        pattern: { shape: "window", size: 220, distance: 500, angle: 8 },
      },
      { type: "ambient", strength: 0.3, color: "#c4d2ff" },
    ],
  },
  blinds: {
    label: "Afternoon blinds",
    lights: [
      {
        type: "directional",
        angle: 150,
        elevation: 30,
        softness: 0.015,
        strength: 0.45,
        color: "#ffd59a",
        intensity: 0.9,
        pattern: { shape: "blinds", size: 34, distance: 400, angle: -12 },
      },
      { type: "ambient", strength: 0.3 },
    ],
  },
  leaves: {
    label: "Under a tree",
    lights: [
      {
        type: "directional",
        angle: 160,
        elevation: 55,
        softness: 0.03,
        strength: 0.55,
        color: "#fff1c9",
        intensity: 0.8,
        pattern: { shape: "leaves", size: 80, distance: 600, motion: 0.4 },
      },
      { type: "ambient", strength: 0.3, color: "#d4ead8" },
    ],
  },
  pool: {
    label: "By the pool",
    lights: [
      {
        type: "directional",
        angle: 180,
        elevation: 60,
        softness: 0.01,
        strength: 0.45,
        color: "#e8fbff",
        intensity: 0.8,
        pattern: { shape: "water", size: 110, distance: 300, motion: 0.6 },
      },
      { type: "ambient", strength: 0.3, color: "#a8dcff" },
    ],
  },
  candle: {
    label: "Candlelight",
    grounded: true,
    night: 1,
    fill: 0.07,
    fillColor: "#ffc79a",
    lights: [
      {
        type: "point",
        x: W * 0.62,
        y: H * 0.95,
        height: 90,
        size: 10,
        radius: 1200,
        color: "#ff9440",
        intensity: 1.4,
        strength: 0.5,
        flicker: 0.35,
        glare: 0.5,
        warmth: 1,
      },
    ],
  },
  studio: {
    label: "Studio daylight",
    lights: [
      {
        type: "area",
        x: W * 0.25,
        y: H * 0.1,
        width: W * 0.35,
        depth: 160,
        height: 420,
        strength: 0.6,
        radius: 0,
      },
      { type: "ambient", strength: 0.35, gradient: 0.4 },
    ],
  },
  golden: {
    label: "Golden hour",
    grounded: true,
    lights: [
      {
        type: "directional",
        angle: 200,
        elevation: 12,
        softness: 0.5,
        strength: 0.5,
        color: "#ffb36b",
        intensity: 0.9,
        haze: 0.25,
      },
      // A blue evening sky: it fills the shadows, so they come out cool.
      { type: "ambient", strength: 0.25, color: "#8fa8ff" },
    ],
  },
  moon: {
    label: "Moonlight",
    night: 1,
    theme: "dark",
    lights: [
      {
        type: "directional",
        angle: 120,
        elevation: 35,
        softness: 0.6,
        strength: 0.6,
        color: "#a9c2ff",
        intensity: 0.5,
      },
      { type: "ambient", strength: 0.35 },
    ],
  },
  neon: {
    label: "Neon street",
    theme: "dark",
    lights: [
      {
        type: "tube",
        x1: W * 0.03,
        y1: H * 0.15,
        x2: W * 0.03,
        y2: H * 0.9,
        height: 140,
        radius: W * 0.7,
        color: "#ff3fd0",
        strength: 0.55,
        glare: 0.4,
        pulse: 0.15,
      },
      {
        type: "tube",
        x1: W * 0.97,
        y1: H * 0.15,
        x2: W * 0.97,
        y2: H * 0.9,
        height: 140,
        radius: W * 0.7,
        color: "#2fe8ff",
        strength: 0.55,
        glare: 0.4,
      },
      { type: "ambient", strength: 0.15 },
    ],
  },
  gallery: {
    label: "Gallery spots",
    night: 0.8,
    lights: [0.25, 0.75].map(
      (f): LightInput => ({
        type: "spot",
        x: W * f,
        y: 0,
        target: { x: W * f, y: H * 0.45 },
        cone: 38,
        feather: 0.6,
        height: 520,
        strength: 0.35,
        color: "#fff1dc",
      }),
    ),
  },
  stage: {
    label: "Follow-spot",
    theme: "dark",
    night: 1,
    fill: 0.05,
    lights: [
      {
        // A follow-spot high above the page's top edge: the pointer is the
        // performer, and the beam's pool stretches as it moves away.
        type: "spot",
        x: W * 0.5,
        y: -120,
        target: "cursor",
        cone: 12,
        feather: 0.35,
        height: 900,
        strength: 0.55,
        intensity: 1.3,
        color: "#fff3e0",
        haze: 0.2,
        dust: 0.6,
      },
    ],
  },
  flashlight: {
    label: "Flashlight",
    theme: "dark",
    night: 1,
    fill: 0.07,
    fillColor: "#ffc79a",
    lights: [
      {
        type: "cursor",
        height: 160,
        size: 16,
        radius: 700,
        intensity: 1.4,
        strength: 0.6,
        glare: 0.2,
        warmth: 0.3,
      },
    ],
  },
  fire: {
    label: "Fireplace",
    grounded: true,
    night: 1,
    fill: 0.07,
    fillColor: "#ffc79a",
    lights: [
      {
        type: "area",
        x: W * 0.5,
        y: H + 60,
        width: 420,
        depth: 80,
        height: 120,
        radius: 1600,
        color: "#ff8a3a",
        intensity: 1.5,
        strength: 0.6,
        flicker: 0.4,
        warmth: 1,
      },
    ],
  },
};

const picked = params.get("s") ?? "day";
const scenario = SCENARIOS[picked] ?? SCENARIOS.day;
const pick = document.querySelector<HTMLSelectElement>("#pick");
for (const [key, s] of Object.entries(SCENARIOS)) {
  const o = new Option(s.label, key, false, key === picked);
  pick?.append(o);
}
pick?.addEventListener("change", () => {
  params.set("s", pick.value);
  location.search = params.toString();
});
const off = document.querySelector<HTMLInputElement>("#off");
if (off) off.checked = params.has("off");
off?.addEventListener("change", () => {
  if (off.checked) params.set("off", "");
  else params.delete("off");
  location.search = params.toString();
});

// ?theme=dark|light overrides the scenario's theme (roadmap 17.3 looks at every
// scenario on a dark page).
const theme = (params.get("theme") as "dark" | "light" | null) ?? scenario?.theme ?? "light";
document.documentElement.dataset.theme = theme;
const status = document.querySelector<HTMLOutputElement>("#status");
if (params.has("off") || !scenario) {
  if (status) {
    status.textContent = "Penumbra off";
    status.dataset.state = "ready";
  }
} else {
  // ?pattern=0 drops the lights' patterns, ?dust=0 their dust (for
  // comparisons).
  const lights = scenario.lights
    .map((l) => {
      if (params.get("pattern") !== "0") return l;
      const { pattern: _, ...rest } = l;
      return rest as LightInput;
    })
    .map((l) => (params.get("dust") === "0" ? { ...l, dust: 0 } : l));
  const scene = createScene({
    theme,
    quality: (params.get("quality") ?? "auto") as Quality,
    // ?renderer=css: the CSS fallback (roadmap 19.2).
    renderer: (params.get("renderer") ?? "auto") as "auto" | "webgpu" | "css",
    // ?night=0..1 overrides the scenario's night (roadmap 19.4 looks at
    // partial nights).
    night: params.has("night") ? Number(params.get("night")) : (scenario.night ?? 0),
    // ?grounded=0|1 overrides the scenario's choice (for comparisons).
    grounded: params.has("grounded")
      ? params.get("grounded") !== "0"
      : (scenario.grounded ?? false),
    lights: scenario.fill
      ? [
          ...lights,
          { type: "ambient", strength: scenario.fill, color: scenario.fillColor ?? "#ffffff" },
        ]
      : lights,
  });
  (window as unknown as { penumbra: typeof scene }).penumbra = scene;
  void scene.ready.then((m) => {
    if (!status) return;
    status.textContent = m === "webgpu" ? "WebGPU" : "No WebGPU: CSS fallback";
    status.dataset.state = "ready";
    status.dataset.mode = m;
  });
}
