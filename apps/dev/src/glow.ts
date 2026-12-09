import { createScene, type Quality, type Theme } from "penumbra";

// Bounce-light bench page (glow.html). URL options:
//   ?bounce=0         no bounce light (the comparison baseline)
//   ?strength=1.5     veil strength
//   ?color=%2300c2ff  the button's colour (any CSS colour)
//   ?quality=, ?theme=light|dark
const params = new URLSearchParams(location.search);
const theme = (params.get("theme") ?? "light") as Theme;
document.documentElement.dataset.theme = theme;
const color = params.get("color");
if (color) document.documentElement.style.setProperty("--glow", color);

const strength = params.get("strength");
const scene = await createScene({
  quality: (params.get("quality") ?? "auto") as Quality,
  theme,
  bounce: params.get("bounce") === "0" ? false : strength ? { strength: Number(strength) } : {},
});

const status = document.querySelector<HTMLOutputElement>("#status");
if (status) {
  status.textContent = scene ? "WebGPU ready" : "WebGPU unavailable";
  status.dataset.state = scene ? "ready" : "unavailable";
}
if (scene) (window as unknown as { penumbra: typeof scene }).penumbra = scene;
