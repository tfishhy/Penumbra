import {
  createScene,
  type LightInput,
  presetLights,
  type Quality,
  type Scene,
} from "penumbra-light";

// Light that changes (moving.html): live colour, the aurora preset, light
// through blinds, and a room that goes dark while its lamps come on. The home
// page shows it in a frame (moving-frame.ts): one scene of its own, which each
// view sets anew. The page sends its renderer; the frame says how tall
// it is.

type Renderer = "webgpu" | "css" | "off";
type View = "colour" | "aurora" | "blinds" | "evening";

const $ = <T extends Element>(s: string) => document.querySelector(s) as T;
const $$ = <T extends Element>(s: string) => [...document.querySelectorAll<T>(s)];

const params = new URLSearchParams(location.search);
let renderer: Renderer =
  ((document.body.dataset.moving ?? params.get("renderer")) as Renderer | null) ??
  ("gpu" in navigator ? "webgpu" : "css");
const quality = (params.get("quality") as Quality | null) ?? "auto";
let view: View = (params.get("view") as View | null) ?? "colour";
let auroraDark = false;
let night = false;
/** Nothing moves while the frame is off the screen. */
let onScreen = true;
let scene: Scene | null = null;

const stage = $<HTMLElement>("#stage");
const SOFT: LightInput[] = [
  { type: "directional", strength: 0.35 },
  { type: "ambient", strength: 0.3 },
];

/** What the view is lit by, how dark its room is, and the code that says so. */
const VIEWS: Record<
  View,
  { lights(): LightInput[]; dark(): boolean; night(): number; code(): string; note: string }
> = {
  colour: {
    lights: () => [{ type: "ambient", strength: 0.35 }],
    dark: () => true,
    night: () => 0.35,
    code: () => `<form data-depth="12"
  data-light="#efdcb4"
  data-light-colors=
    "#efdcb4, #e3c3a2, #d6d4b0, #e3c3a2 16"
  data-glare="0.14 40">`,
    note: "Three warm whites that drift into each other, sixteen seconds a round. Or say “rainbow”. Readers who ask for less motion see one colour that stays.",
  },
  aurora: {
    lights: () => {
      // The preset is laid out for a window: here, for the stage in it.
      const { x, y, width, height } = stage.getBoundingClientRect();
      return presetLights("aurora", { width, height }).lights.map((l) =>
        l.type === "point" ? { ...l, x: (l.x ?? 0) + x + scrollX, y: (l.y ?? 0) + y + scrollY } : l,
      );
    },
    dark: () => auroraDark,
    night: () => 0,
    code: () => `createScene({
  preset: "aurora",
  theme: "${auroraDark ? "dark" : "light"}",
});`,
    note: "Four pools of colour that drift and change behind your content, in a light theme and a dark one.",
  },
  blinds: {
    lights: () => [
      {
        type: "directional",
        angle: 118,
        elevation: 42,
        strength: 0.3,
        softness: 0.35,
        temperature: 4200,
        pattern: { shape: "blinds", size: 64, angle: 14, motion: onScreen ? 0.5 : 0 },
      },
      { type: "ambient", strength: 0.32 },
    ],
    dark: () => false,
    night: () => 0,
    code: () => `scene.setLights([
  {
    type: "directional",
    strength: 0.3,
    softness: 0.35,
    temperature: 4200,
    pattern: {
      shape: "blinds",
      size: 64,
      angle: 14,
      motion: 0.5,
    },
  },
]);`,
    note: "Also “window”, “leaves” and “water”. The slats fall on the page and, moved by its height, on the card.",
  },
  evening: {
    lights: () =>
      night
        ? [
            ...["#lamp-1", "#lamp-2"].map((id, i): LightInput => {
              const r = $(id).getBoundingClientRect();
              return {
                type: "point",
                x: r.left + scrollX,
                y: r.bottom + scrollY + 9,
                height: 130,
                size: 16,
                radius: 520,
                temperature: 2500,
                intensity: 1.3,
                startUp: "bulb",
                delay: 700 + 500 * i,
              };
            }),
            { type: "ambient", strength: 0.25 },
          ]
        : SOFT,
    dark: () => night,
    night: () => (night ? 0.6 : 0),
    code: () => `scene.setNight(${night ? 0.6 : 0}, { duration: 1600 });
scene.setLights([
${
  night
    ? `  { type: "point", at: "#lamp-1",
    startUp: "bulb", delay: 700 },
  { type: "point", at: "#lamp-2",
    startUp: "bulb", delay: 1200 },`
    : `  { type: "directional", strength: 0.35 },`
}
]);`,
    note: "The bulbs warm up from ember red, one after the other. “neon” strikes twice before it holds.",
  },
};

const still = matchMedia("(prefers-reduced-motion: reduce)");

/** Show the view as it is now; its light eased to over `ms`. */
function show(ms = 0) {
  const now = VIEWS[view];
  for (const el of $$<HTMLElement>(".view")) el.hidden = el.dataset.for !== view;
  for (const b of $$<HTMLButtonElement>("[data-view]"))
    b.setAttribute("aria-pressed", String(b.dataset.view === view));
  stage.classList.toggle("dark", now.dark());
  stage.dataset.view = view;
  $("#code").textContent = now.code();
  $("#note").textContent = now.note;
  const theme = $("#theme");
  theme.textContent = auroraDark ? "Light page" : "Dark page";
  theme.setAttribute("aria-pressed", String(auroraDark));
  const dusk = $("#dusk");
  dusk.textContent = night ? "Bring back the day" : "Let night fall";
  dusk.setAttribute("aria-pressed", String(night));
  if (!scene) return;
  const ease = ms && !still.matches ? { duration: ms } : undefined;
  scene.setTheme(now.dark() ? "dark" : "light");
  scene.setLights(now.lights(), ease);
  scene.setNight(now.night(), ease);
}

function start() {
  scene?.destroy();
  scene = null;
  if (renderer !== "off") {
    const now = VIEWS[view];
    scene = createScene({
      root: stage,
      renderer,
      quality,
      theme: now.dark() ? "dark" : "light",
      lights: now.lights(),
      night: now.night(),
      zIndex: 5,
    });
  }
  Object.assign(window, { penumbra: scene });
  show();
}

for (const b of $$<HTMLButtonElement>("[data-view]"))
  b.addEventListener("click", () => {
    view = b.dataset.view as View;
    night = false;
    show();
  });
$("#theme").addEventListener("click", () => {
  auroraDark = !auroraDark;
  show(500);
});
$("#dusk").addEventListener("click", () => {
  night = !night;
  show(1600);
});
$("form").addEventListener("submit", (e) => e.preventDefault());

// Off the screen, the lights are out and the colours stop.
new IntersectionObserver(
  ([e]) => {
    if (!e || e.isIntersecting === onScreen) return;
    onScreen = e.isIntersecting;
    if (onScreen) show();
    else scene?.setLights(SOFT);
    for (const el of $$<HTMLElement>("[data-light-colors], [data-colors-off]")) {
      const [from, to] = onScreen
        ? ["data-colors-off", "data-light-colors"]
        : ["data-light-colors", "data-colors-off"];
      const colours = el.getAttribute(from);
      if (colours) el.setAttribute(to, colours);
      el.removeAttribute(from);
    }
  },
  { threshold: 0.1 },
).observe(stage);

// Lights in places follow the stage's size.
let width = 0;
new ResizeObserver(() => {
  if (stage.clientWidth === width) return;
  width = stage.clientWidth;
  if (scene) show();
}).observe(stage);

addEventListener("message", (e) => {
  if (e.source !== parent || e.origin !== origin) return;
  const next = e.data?.penumbraRenderer;
  if ((next === "webgpu" || next === "css" || next === "off") && next !== renderer) {
    renderer = next;
    start();
  }
});
if (parent !== window)
  new ResizeObserver(() =>
    parent.postMessage(
      { penumbraMovingHeight: Math.ceil($(".moving").getBoundingClientRect().height) },
      origin, // (location's is "null" in a frame that was written in place)
    ),
  ).observe($(".moving"));

start();
