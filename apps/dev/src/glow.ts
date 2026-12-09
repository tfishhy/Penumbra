import { createScene, type Quality, type Theme } from "penumbra-light";

// Bounce-light bench page (glow.html). URL options:
//   ?bounce=0         no bounce light (the comparison baseline)
//   ?strength=1.5     veil strength
//   ?color=%2300c2ff  the button's colour (any CSS colour)
//   ?quality=, ?theme=light|dark, ?renderer=css (the fallback)
const params = new URLSearchParams(location.search);
const theme = (params.get("theme") ?? "light") as Theme;
document.documentElement.dataset.theme = theme;
const color = params.get("color");
if (color) document.documentElement.style.setProperty("--glow", color);

const strength = params.get("strength");
const scene = createScene({
  worker: params.has("worker"),
  renderer: (params.get("renderer") ?? "auto") as "auto" | "webgpu" | "css",
  quality: (params.get("quality") ?? "auto") as Quality,
  theme,
  bounce: params.get("bounce") === "0" ? false : strength ? { strength: Number(strength) } : {},
});

(window as unknown as { penumbra: typeof scene }).penumbra = scene;
const mode = await scene.ready;
const status = document.querySelector<HTMLOutputElement>("#status");
if (status) {
  status.textContent = mode === "webgpu" ? "WebGPU ready" : `${mode} (no bounce light)`;
  status.dataset.state = "ready";
  status.dataset.mode = mode;
}
