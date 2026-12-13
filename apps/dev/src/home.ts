import { createScene, type LightInput, type Scene, sunAt } from "penumbra-light";

// The product page (home.html): Penumbra's landing page, lit by Penumbra.
// The compare bar switches the renderer (WebGPU, the CSS fallback that
// browsers without WebGPU get, or off) and the mood. Both are kept in the
// URL (?renderer=webgpu|css|off&mood=day|lamp|night) so a view can be shared.

type Renderer = "webgpu" | "css" | "off";
type Mood = "day" | "lamp" | "night";

const params = new URLSearchParams(location.search);
const hasWebGPU = "gpu" in navigator;
let renderer: Renderer =
  (params.get("renderer") as Renderer | null) ?? (hasWebGPU ? "webgpu" : "css");
if (renderer === "webgpu" && !hasWebGPU) renderer = "css";
let mood: Mood = (params.get("mood") as Mood | null) ?? "day";

const status = document.querySelector("#status") as HTMLOutputElement;
let scene: Scene | null = null;

/** Where the desk lamp hangs: above the hero's composition (document px). */
function lampSpot() {
  const r = (document.querySelector(".hero-visual") as HTMLElement).getBoundingClientRect();
  return { x: r.left + r.width * 0.45 + scrollX, y: r.top + scrollY + 40 };
}

/** Each mood's lights and how dark the room is. */
function moodOf(m: Mood): { lights: LightInput[]; night: number } {
  const { x, y } = lampSpot();
  const lamp: LightInput = {
    type: "point",
    x,
    y,
    height: 300,
    size: 30,
    radius: 1400,
    color: "#ffd3a1",
    intensity: 1.2,
  };
  if (m === "day") {
    // Mid-morning sun from the upper left, and the sky filling the shadows.
    return {
      lights: [
        { type: "directional", ...sunAt(10) },
        { type: "ambient", strength: 0.3 },
      ],
      night: 0,
    };
  }
  if (m === "lamp") return { lights: [lamp, { type: "ambient", strength: 0.3 }], night: 0 };
  // Night: the lamp, and a warm light that follows the pointer (or a finger).
  return {
    lights: [lamp, { type: "cursor", color: "#ffc98f" }, { type: "ambient", strength: 0.2 }],
    night: 0.82,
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

/** A new mood eases in over 0.6 s; the renderer stays. */
function applyMood() {
  if (!scene) return;
  const { lights, night } = moodOf(mood);
  scene.setLights(lights, { duration: 600 });
  scene.setNight(night, { duration: 600 });
}

function syncButtons() {
  for (const b of document.querySelectorAll<HTMLButtonElement>("[data-renderer]")) {
    b.setAttribute("aria-pressed", String(b.dataset.renderer === renderer));
    if (b.dataset.renderer === "webgpu" && !hasWebGPU) {
      b.disabled = true;
      b.title = "This browser has no WebGPU: it gets the CSS fallback.";
    }
  }
  for (const b of document.querySelectorAll<HTMLButtonElement>("[data-mood]")) {
    b.setAttribute("aria-pressed", String(b.dataset.mood === mood));
    b.disabled = renderer === "off";
  }
  const url = new URL(location.href);
  url.searchParams.set("renderer", renderer);
  url.searchParams.set("mood", mood);
  history.replaceState(null, "", url);
}

for (const b of document.querySelectorAll<HTMLButtonElement>("[data-renderer]")) {
  b.addEventListener("click", () => {
    const next = b.dataset.renderer as Renderer;
    if (next === renderer) return;
    renderer = next;
    syncButtons();
    start();
  });
}
for (const b of document.querySelectorAll<HTMLButtonElement>("[data-mood]")) {
  b.addEventListener("click", () => {
    const next = b.dataset.mood as Mood;
    if (next === mood) return;
    mood = next;
    syncButtons();
    applyMood();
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
start();
