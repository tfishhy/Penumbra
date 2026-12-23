import { createScene, type LightInput, type Scene } from "penumbra-light";

// One small page under four kinds of light, framed on the home page. The home
// page tells it which renderer to use; the mood is chosen here.

type Mood = "live" | "aurora" | "blinds" | "nightfall";
type Renderer = "webgpu" | "css" | "off";
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const params = new URLSearchParams(location.search);
const root = $("moods");
const buttons = [...document.querySelectorAll<HTMLButtonElement>("[data-mood]")];
const word = $("word");
/** Lamplight that comes out through leaves: the glasshouse, lit from within. */
const COLOURS = "#ffb95e, #d9c56a, #7fb87a, #d9c56a 20";

let mood = (params.get("d") ?? "live") as Mood;
if (!buttons.some((b) => b.dataset.mood === mood)) mood = "live";
let renderer = (params.get("renderer") ?? ("gpu" in navigator ? "webgpu" : "css")) as Renderer;
let scene: Scene | null = null;

const CODE: Record<Mood, string> = {
  live: `<h3 data-light data-light-colors="${COLOURS}">`,
  aurora: `createScene({ preset: "aurora" })`,
  blinds: `{ type: "directional", pattern: { shape: "blinds" } }`,
  nightfall: `scene.setNight(0.6, { duration: 1600 })`,
};

/** A lamp over each of the three cards, which come on one after another. */
const lamps = (): LightInput[] =>
  [...document.querySelectorAll("li")].map((el, i) => {
    const r = el.getBoundingClientRect();
    return {
      type: "point",
      x: r.left + scrollX + r.width / 2,
      y: r.top + scrollY - 18,
      height: 90,
      size: 14,
      radius: 460,
      intensity: 1.7,
      color: "#ffc27a",
      glare: 0.35,
      startUp: "bulb",
      delay: 900 + 350 * i,
    };
  });

function light() {
  const dark = mood === "live" || mood === "nightfall";
  root.classList.toggle("dark", dark);
  $("code").textContent = CODE[mood];
  for (const b of buttons) b.setAttribute("aria-pressed", String(b.dataset.mood === mood));
  if (mood === "live" && renderer !== "off")
    Object.assign(word.dataset, { light: "#ffb95e", lightColors: COLOURS, glare: "0.45 34" });
  else for (const name of ["light", "lightColors", "glare"]) delete word.dataset[name];
  if (!scene) return;
  scene.setTheme(dark ? "dark" : "light");
  if (mood === "aurora") scene.setPreset("aurora");
  else if (mood === "blinds")
    scene.setLights([
      {
        type: "directional",
        angle: 130,
        elevation: 48,
        softness: 0.025,
        strength: 0.32,
        color: "#ffdca8",
        pattern: { shape: "blinds", size: 64, distance: 300, angle: -14 },
      },
      { type: "ambient", strength: 0.35 },
    ]);
  else if (mood === "nightfall") scene.setLights([...lamps(), { type: "ambient", strength: 0.3 }]);
  else scene.setLights([{ type: "ambient", strength: 0.34 }]);
  scene.setNight(mood === "nightfall" ? 0.6 : 0, { duration: mood === "nightfall" ? 1600 : 500 });
}

function start() {
  scene?.destroy();
  scene = renderer === "off" ? null : createScene({ renderer, lights: [] });
  (window as unknown as { penumbra: Scene | null }).penumbra = scene;
  light();
  const status = $("status");
  status.dataset.state = "starting";
  void Promise.resolve(scene?.ready).then(() => {
    status.dataset.state = "ready";
  });
}

for (const b of buttons)
  b.addEventListener("click", () => {
    mood = b.dataset.mood as Mood;
    light();
  });
$("ticket").addEventListener("click", (e) => e.preventDefault());
addEventListener("message", (e) => {
  if (e.source !== parent || e.origin !== location.origin) return;
  const next = e.data?.penumbraRenderer;
  if (/^(webgpu|css|off)$/.test(next) && next !== renderer) {
    renderer = next;
    start();
  }
});
// The lamps hang over the cards, wherever those are now.
let settle: ReturnType<typeof setTimeout>;
addEventListener("resize", () => {
  clearTimeout(settle);
  settle = setTimeout(light, 200);
});
start();
