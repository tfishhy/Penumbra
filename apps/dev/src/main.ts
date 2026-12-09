import { createScene, type DirectionalLight, type Slab } from "penumbra";

const status = document.querySelector<HTMLOutputElement>("#status");
const button = document.querySelector<HTMLButtonElement>("#click-me");
const controls = document.querySelector<HTMLFormElement>("#controls");

// Proves pointer events pass through the overlay to the real HTML.
let clicks = 0;
button?.addEventListener("click", () => {
  clicks += 1;
  button.textContent = `Clicked ${clicks} times`;
});

/**
 * Read every [data-depth] element once and turn it into a slab.
 * M1 only: no live sync (M2 moves this into the engine, with observers).
 *
 * data-depth is relative to the nearest lit ancestor, so a badge with depth 4
 * on a card with depth 8 floats at 12. querySelectorAll returns document
 * order, so a parent is always processed before its children.
 */
function readSlabs(): Slab[] {
  const zOf = new Map<Element, number>();
  const slabs: Slab[] = [];
  for (const el of document.querySelectorAll<HTMLElement>("[data-depth]")) {
    const parent = el.parentElement?.closest("[data-depth]");
    const z = Number.parseFloat(el.dataset.depth ?? "0") + (parent ? (zOf.get(parent) ?? 0) : 0);
    zOf.set(el, z);
    const rect = el.getBoundingClientRect();
    slabs.push({
      x: rect.left + window.scrollX,
      y: rect.top + window.scrollY,
      width: rect.width,
      height: rect.height,
      radius: Number.parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0,
      z,
    });
  }
  return slabs;
}

const params = new URLSearchParams(location.search);
const debug = params.has("debug");

// Light settings can be overridden from the URL, e.g. ?angle=90&elevation=30.
const light: Partial<DirectionalLight> = {};
for (const key of ["angle", "elevation", "softness", "strength"] as const) {
  const value = params.get(key);
  if (value !== null) light[key] = Number(value);
}

const scene = await createScene({
  light,
  slabs: readSlabs(),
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
  // Layout changes with the window size; M1 simply re-reads everything.
  window.addEventListener("resize", () => scene.setSlabs(readSlabs()));

  // Wire the light controls both ways.
  for (const input of controls?.querySelectorAll("input") ?? []) {
    const key = input.name as "angle" | "elevation" | "softness" | "strength";
    input.value = String(scene.light[key]);
    input.addEventListener("input", () => scene.setLight({ [key]: Number(input.value) }));
  }
}
