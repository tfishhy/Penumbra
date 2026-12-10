import {
  createScene,
  type LightInput,
  type Quality,
  THEME_LIGHTS,
  type Theme,
} from "penumbra-light";

// Material showcase: the lit column next to a CSS-only copy of it.
// URL: ?light=sun|lamp|cursor&theme=light|dark (the toolbar edits both).

type LightMode = "sun" | "lamp" | "cursor";

const params = new URLSearchParams(location.search);
let mode = (params.get("light") ?? "sun") as LightMode;
let theme = (params.get("theme") ?? "light") as Theme;

// The comparison column: the same markup, unlit. Depths move to
// data-elevation (the CSS picks a bigger shadow stack for higher ones) so
// the engine ignores the copy.
const lit = document.querySelector<HTMLElement>("#lit");
if (lit) {
  const copy = lit.cloneNode(true) as HTMLElement;
  copy.id = "css";
  copy.classList.add("css");
  copy.setAttribute("aria-labelledby", "css-title");
  const title = copy.querySelector("h2");
  if (title) {
    title.id = "css-title";
    title.textContent = "CSS box-shadow";
  }
  for (const el of copy.querySelectorAll<HTMLElement>("[data-depth]")) {
    el.dataset.elevation = el.dataset.depth;
    delete el.dataset.depth;
    delete el.dataset.material;
  }
  lit.after(copy);
}

/** The light rig for a mode, starting from the theme's own sun and sky. */
function lightsFor(mode: LightMode, theme: Theme): LightInput[] {
  const rig = THEME_LIGHTS[theme];
  const sun = { ...rig.sun, type: "directional" as const };
  const sky = { ...rig.sky, type: "ambient" as const };
  const stage = lit?.querySelector(".stage")?.getBoundingClientRect();
  switch (mode) {
    case "lamp": {
      // A lamp above the stage's top-left quarter, in document px.
      const x = (stage?.left ?? 0) + (stage?.width ?? 0) * 0.3 + window.scrollX;
      const y = (stage?.top ?? 0) + (stage?.height ?? 0) * 0.25 + window.scrollY;
      return [{ type: "point", x, y, height: 300, size: 120, strength: 0.4 }, sky];
    }
    case "cursor":
      // A dim sun keeps the scene readable; the cursor adds the show.
      return [
        { ...sun, strength: 0.2, intensity: 0.4 },
        { type: "cursor", height: 220, size: 80, radius: 600, strength: 0.35, intensity: 1 },
        sky,
      ];
    default:
      return [sun, sky];
  }
}

const status = document.querySelector<HTMLOutputElement>("#status");
document.documentElement.dataset.theme = theme;

// ?quality=low|medium|high (default auto), for comparing resolutions.
const quality = (new URLSearchParams(location.search).get("quality") ?? "auto") as Quality;
const scene = createScene({ lights: lightsFor(mode, theme), quality });
(window as unknown as { penumbra: typeof scene }).penumbra = scene;
void scene.ready.then((m) => {
  if (!status) return;
  status.textContent = m === "webgpu" ? "WebGPU" : "No WebGPU: CSS fallback";
  status.dataset.state = "ready";
  status.dataset.mode = m;
});

const toolbar = document.querySelector<HTMLFormElement>("#toolbar");
for (const input of toolbar?.querySelectorAll<HTMLInputElement>("input") ?? []) {
  input.checked = input.value === (input.name === "light" ? mode : theme);
  input.addEventListener("change", () => {
    if (input.name === "light") mode = input.value as LightMode;
    else theme = input.value as Theme;
    document.documentElement.dataset.theme = theme;
    scene.setLights(lightsFor(mode, theme));
    const url = new URL(location.href);
    url.searchParams.set("light", mode);
    url.searchParams.set("theme", theme);
    history.replaceState(null, "", url);
  });
}
