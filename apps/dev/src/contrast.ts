import { createScene, type Quality } from "penumbra-light";

// Label contrast under glows (roadmap 7.3). Body-text labels on surfaces
// whose whole top can glow (translucent, paper, frosted, velvet, gloss,
// matte for reference), a low lamp among them, and a glowing button beside
// the last row. ?theme=light|dark, ?lamp=0 (sky only).
const params = new URLSearchParams(location.search);
const theme = params.get("theme") === "dark" ? "dark" : "light";
document.documentElement.dataset.theme = theme;

const MATERIALS = ["matte", "paper", "translucent", "frosted", "velvet", "gloss", "matte"];
const main = document.querySelector("#cards");
MATERIALS.forEach((material, i) => {
  const card = document.createElement("article");
  card.className = "label";
  card.id = `label-${i}`;
  card.dataset.depth = "16";
  card.dataset.material = material;
  card.innerHTML = `<h2>${material}</h2><p>Body text on a lit surface.</p><span class="ink"></span>`;
  main?.append(card);
});
const emitter = document.createElement("button");
emitter.type = "button";
emitter.className = "emitter";
emitter.dataset.depth = "8";
emitter.dataset.material = "emissive";
emitter.textContent = "Glow";
main?.append(emitter);

// The lamp low over the gap between the two rows, so every card's top is
// lit from the side (where translucency glows most).
const lamp = { type: "point" as const, x: 60 + 2 * 228 - 14, y: 40 + 56 + 145, height: 90 };
const scene = createScene({
  theme,
  quality: (params.get("quality") ?? "high") as Quality,
  lights:
    params.get("lamp") === "0"
      ? [{ type: "ambient" }]
      : [{ ...lamp, size: 30, radius: 900, strength: 0.5, intensity: 1 }, { type: "ambient" }],
});
(window as unknown as { penumbra: typeof scene }).penumbra = scene;
const status = document.querySelector<HTMLOutputElement>("#status");
void scene.ready.then((m) => {
  if (!status) return;
  status.textContent = m === "webgpu" ? "WebGPU" : "No WebGPU: CSS fallback";
  status.dataset.state = "ready";
  status.dataset.mode = m;
});
