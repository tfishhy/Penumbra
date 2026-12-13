import {
  createScene,
  type DirectionalLight,
  type LightInput,
  type Quality,
  type ThemeOption,
} from "penumbra-light";

const status = document.querySelector<HTMLOutputElement>("#status");
const button = document.querySelector<HTMLButtonElement>("#click-me");
const controls = document.querySelector<HTMLFormElement>("#controls");

// Proves pointer events pass through the overlay to the real HTML.
let clicks = 0;
button?.addEventListener("click", () => {
  clicks += 1;
  button.textContent = `Clicked ${clicks} times`;
});

const params = new URLSearchParams(location.search);
const debug = params.has("debug");

// Light settings can be overridden from the URL, e.g. ?angle=90&elevation=30.
const light: Partial<DirectionalLight> = {};
for (const key of ["angle", "elevation", "softness", "strength"] as const) {
  const value = params.get(key);
  if (value !== null) light[key] = Number(value);
}

// Sky light (contact shadows): ?ambient=0 turns it off, ?ambient=0.4 sets its
// strength. Either way the lights are then explicit, so the theme's rig is
// not used.
const ambient = params.get("ambient");
const lights: LightInput[] | null =
  ambient === null
    ? null
    : [
        { type: "directional", ...light },
        ...(ambient === "0" ? [] : [{ type: "ambient" as const, strength: Number(ambient) }]),
      ];

// ?theme=light|dark forces a theme (page colours and light rig); default
// "auto" follows the OS setting.
const theme = (params.get("theme") ?? "auto") as ThemeOption;
const applyPageTheme = (t: ThemeOption) => {
  if (t === "auto") delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = t;
};
applyPageTheme(theme);

const quality = (params.get("quality") ?? "auto") as Quality;

// ?renderer=css forces the fallback (what browsers without WebGPU get).
const renderer = (params.get("renderer") ?? "auto") as "auto" | "webgpu" | "css";

// ?worker renders in a worker (OffscreenCanvas).
// ?fade=0 shows the lighting at once; ?fade=<ms> sets the load fade.
const fade = params.get("fade");
const scene = createScene({
  renderer,
  ...(fade !== null ? { fadeIn: Number(fade) > 0 ? Number(fade) : false } : {}),
  worker: params.has("worker"),
  quality,
  // No slabs given: the engine finds [data-depth] elements and keeps them in sync.
  ...(lights ? { lights } : { light }),
  theme,
  // Premultiplied alpha: a 25%-opaque magenta is (0.25, 0, 0.25, 0.25).
  ...(debug && { clearColor: { r: 0.25, g: 0, b: 0.25, a: 0.25 } }),
});

// Handle for tests and console experiments.
(window as unknown as { penumbra: typeof scene }).penumbra = scene;

const mode = await scene.ready;
if (status) {
  status.textContent =
    mode === "webgpu"
      ? `WebGPU ready (${scene.gpu?.format ?? "in a worker"})`
      : `${mode}: CSS fallback`;
  status.dataset.state = "ready";
  status.dataset.mode = mode;
}

{
  const select = controls?.querySelector<HTMLSelectElement>("select[name=quality]");
  if (select) {
    select.value = quality === "auto" ? "medium" : quality;
    select.addEventListener("change", () => scene.setQuality(select.value as Quality));
  }
  const themeSelect = controls?.querySelector<HTMLSelectElement>("select[name=theme]");
  if (themeSelect) {
    themeSelect.value = theme;
    themeSelect.addEventListener("change", () => {
      const t = themeSelect.value as ThemeOption;
      applyPageTheme(t);
      scene.setTheme(t);
    });
  }

  // Wire the light controls both ways.
  for (const input of controls?.querySelectorAll("input") ?? []) {
    const key = input.name as "angle" | "elevation" | "softness" | "strength";
    input.value = String(scene.light[key]);
    input.addEventListener("input", () => scene.setLight({ [key]: Number(input.value) }));
  }
}
