import { createScene, type DirectionalLight, type Quality } from "penumbra";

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

const quality = (params.get("quality") ?? "auto") as Quality;

const scene = await createScene({
  quality,
  // No slabs given: the engine finds [data-depth] elements and keeps them in sync.
  light,
  // Premultiplied alpha: a 25%-opaque magenta is (0.25, 0, 0.25, 0.25).
  ...(debug && { clearColor: { r: 0.25, g: 0, b: 0.25, a: 0.25 } }),
});

if (status) {
  status.textContent = scene
    ? `WebGPU ready (${scene.overlay.format})`
    : "WebGPU unavailable: overlay disabled";
  status.dataset.state = scene ? "ready" : "unavailable";
}

if (scene) {
  // Handle for tests and console experiments.
  (window as unknown as { penumbra: typeof scene }).penumbra = scene;

  const select = controls?.querySelector<HTMLSelectElement>("select[name=quality]");
  if (select) {
    select.value = quality === "auto" ? "medium" : quality;
    select.addEventListener("change", () => scene.setQuality(select.value as Quality));
  }

  // Wire the light controls both ways.
  for (const input of controls?.querySelectorAll("input") ?? []) {
    const key = input.name as "angle" | "elevation" | "softness" | "strength";
    input.value = String(scene.light[key]);
    input.addEventListener("input", () => scene.setLight({ [key]: Number(input.value) }));
  }
}
