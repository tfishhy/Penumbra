import { createScene, type LightInput, type SceneOptions, sunAt } from "penumbra-light";

// Nine moods composed from Penumbra's tools (roadmap 14.5). Each recipe is
// the createScene options plus the markup it adds; docs/recipes.md shows
// the same code. ?r=<name>; ?r=off for the page unlit.

const $ = <T extends Element>(s: string) => document.querySelector(s) as T;
const W = 900; // the stage's layout width, CSS px

interface Recipe {
  title: string;
  dark?: boolean;
  /** Attributes the mood adds to the page. */
  markup?: () => void;
  options: SceneOptions;
}

const lamp = (x: number, y: number, extra: Partial<LightInput> = {}): LightInput =>
  ({ type: "point", x, y, height: 240, size: 34, radius: 1100, ...extra }) as LightInput;

export const RECIPES: Record<string, Recipe> = {
  "desk-at-night": {
    title: "A desk at night",
    dark: true,
    options: {
      theme: "dark",
      night: 0.85,
      floor: { gloss: 0.35 },
      lights: [
        lamp(300, 120, { color: "#ffc58a", intensity: 1.2, warmth: 0.6, glare: 0.35 }),
        { type: "ambient", strength: 0.2 },
      ],
    },
  },
  "screen-lit-room": {
    title: "A room lit by a screen",
    dark: true,
    markup: () => {
      // A canvas with a bare data-light shines in what it shows.
      $(".screen").setAttribute("data-light", "");
      const g = $<HTMLCanvasElement>(".screen").getContext("2d");
      if (g) {
        const grad = g.createLinearGradient(0, 0, 64, 36);
        grad.addColorStop(0, "#2f7bff");
        grad.addColorStop(1, "#7c5cff");
        g.fillStyle = grad;
        g.fillRect(0, 0, 64, 36);
      }
    },
    options: { theme: "dark", night: 0.9, lights: [{ type: "ambient", strength: 0.15 }] },
  },
  "morning-blinds": {
    title: "Morning sun through blinds",
    options: {
      lights: [
        {
          type: "directional",
          ...sunAt(8.5),
          haze: 0.35,
          dust: 0.3,
          pattern: { shape: "blinds", size: 30, angle: 20 },
        },
        { type: "ambient", strength: 0.3, gradient: 0.4 },
      ],
    },
  },
  showroom: {
    title: "A polished showroom",
    markup: () => {
      $(".cta").setAttribute("data-material", "emissive");
      for (const card of document.querySelectorAll(".card"))
        card.setAttribute("data-material", "gloss");
    },
    options: {
      floor: { gloss: 0.8 },
      lights: [
        { type: "area", x: W * 0.45, y: 60, width: 420, depth: 140, height: 380, strength: 0.55 },
        { type: "ambient", strength: 0.3 },
      ],
    },
  },
  "desk-at-noon": {
    title: "A desk at noon",
    options: {
      lights: [
        // Noon: a high sun, short shadows.
        { type: "directional", ...sunAt(12.5) },
        { type: "ambient", strength: 0.3 },
        // A desk lamp on anyway, over the left card: by day its pool shows
        // as the page away from it dimming a little (its radius sets how far).
        lamp(170, 150, { height: 200, radius: 460, color: "#ffe0b8", warmth: 0.3 }),
        // And the pointer: a small pool that follows it.
        { type: "cursor" },
      ],
    },
  },
  "stained-glass": {
    title: "Stained glass under a lamp",
    markup: () => {
      // The three cards become coloured glass: data-material="glass" and a
      // see-through colour. Each lets its colour through, so its shadow
      // is coloured light (both renderers, roadmap 24.1).
      const colours = ["rgb(214 48 64 / 0.7)", "rgb(232 168 40 / 0.7)", "rgb(48 96 214 / 0.7)"];
      document.querySelectorAll<HTMLElement>(".card").forEach((card, i) => {
        card.setAttribute("data-material", "glass");
        // Raised well off the page, so the coloured light lands beside them.
        card.setAttribute("data-depth", "28");
        card.style.background = colours[i] ?? "";
      });
    },
    options: {
      lights: [
        // A warm lamp above the middle card, high enough to reach all three:
        // the outer panels' shadows lean outward, coloured.
        lamp(W / 2, 90, { height: 220, color: "#ffd9a8", intensity: 1.3 }),
        { type: "ambient", strength: 0.2 },
      ],
    },
  },
  "lamp-shade": {
    title: "Under a lamp's shade",
    dark: true,
    options: {
      theme: "dark",
      night: 0.5,
      lights: [
        {
          type: "beam",
          x: 420,
          y: 66,
          opening: 170,
          spread: 62,
          radius: 760,
          temperature: 2800,
          intensity: 1.2,
          haze: 0.28,
          glare: 0.7,
          glareSize: 70,
          height: 170,
        },
        { type: "ambient", strength: 0.4 },
      ],
    },
  },
  "logo-light": {
    title: "A logo made of light",
    options: {
      lights: [
        {
          type: "beam",
          outline: "M13 2L4 14h6l-2 8 10-13h-6z",
          x: 420,
          y: 330,
          opening: 400,
          feather: 0.06,
          strength: 0.35,
          color: "#ffe2b0",
        },
        { type: "ambient", strength: 0.25 },
      ],
    },
  },
  "opening-time": {
    title: "Opening time",
    dark: true,
    options: {
      theme: "dark",
      night: 0.6,
      lights: [
        {
          type: "tube",
          x1: 60,
          y1: 174,
          x2: 780,
          y2: 174,
          height: 110,
          radius: 620,
          color: "#ff4fa0",
          colorEnd: "#4f8bff",
          glare: 0.6,
          startUp: "neon",
        },
        lamp(W - 20, 610, {
          height: 200,
          radius: 700,
          temperature: 2700,
          glare: 0.4,
          startUp: "bulb",
          delay: 900,
        }),
        { type: "ambient", strength: 0.3 },
      ],
    },
  },
  "neon-street": {
    title: "Neon on a wet street",
    dark: true,
    markup: () => {
      // A light hidden behind the button: a magenta halo round its edges.
      $(".cta").setAttribute("data-backlight", "#ff3fd0");
    },
    options: {
      theme: "dark",
      night: 0.75,
      floor: { gloss: 0.9 },
      lights: [
        {
          type: "tube",
          x1: 40,
          y1: 140,
          x2: W - 40,
          y2: 140,
          height: 120,
          radius: 700,
          color: "#2fe8ff",
          strength: 0.5,
          glare: 0.4,
          pulse: 0.15,
        },
        { type: "ambient", strength: 0.12 },
      ],
    },
  },
};

const params = new URLSearchParams(location.search);
const name = params.get("r") ?? "desk-at-night";
const pick = $<HTMLSelectElement>("#pick");
for (const [key, r] of [...Object.entries(RECIPES), ["off", { title: "Off" }] as const]) {
  pick.append(new Option(r.title, key, false, key === name));
}
pick.addEventListener("change", () => {
  params.set("r", pick.value);
  location.search = params.toString();
});

const recipe = RECIPES[name];
const status = $<HTMLOutputElement>("#status");
if (!recipe) {
  status.textContent = "off";
  status.dataset.state = "ready";
} else {
  if (recipe.dark) document.body.classList.add("dark");
  recipe.markup?.();
  // ?renderer=css shows the fallback (the recipes run on both).
  const renderer = params.get("renderer");
  const scene = createScene({
    quality: "medium",
    ...recipe.options,
    ...(renderer === "css" || renderer === "webgpu" ? { renderer } : {}),
  });
  (window as unknown as { penumbra: typeof scene }).penumbra = scene;
  void scene.ready.then((m) => {
    status.textContent = m;
    status.dataset.state = "ready";
  });
}
