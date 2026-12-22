import { createScene, type Quality } from "penumbra-light";
import { lightFromCss } from "penumbra-light/css";

// Lighting in the stylesheet (e2e: stylesheet.spec.ts). ?dark wears the dark
// theme's class; ?renderer=css is what a browser without WebGPU shows.
const params = new URLSearchParams(location.search);
document.body.classList.toggle("dark", params.has("dark"));
const scene = createScene({
  quality: (params.get("quality") as Quality) ?? "auto",
  renderer: params.get("renderer") === "css" ? "css" : "auto",
});
const css = lightFromCss(scene);
Object.assign(window, { penumbra: scene, css });
const status = document.querySelector<HTMLOutputElement>("#status");
void scene.ready.then((mode) => {
  if (!status) return;
  status.textContent = mode;
  status.dataset.state = "ready";
});
