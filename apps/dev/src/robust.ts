import { createScene, type Quality } from "penumbra-light";

// Real-page cases (roadmap 6.2). ?many=N adds N small lit chips.
const params = new URLSearchParams(location.search);
const many = Number(params.get("many") ?? 0);
const grid = document.querySelector("#many");
for (let i = 0; i < many; i++) {
  const chip = document.createElement("div");
  chip.className = "chip";
  chip.dataset.depth = "4";
  grid?.append(chip);
}

const quality = (params.get("quality") ?? "auto") as Quality;
const scene = createScene({ quality, theme: "light" });
(window as unknown as { penumbra: typeof scene }).penumbra = scene;
const status = document.querySelector<HTMLOutputElement>("#status");
void scene.ready.then((m) => {
  if (!status) return;
  status.textContent = m === "webgpu" ? "WebGPU" : "No WebGPU: CSS fallback";
  status.dataset.state = "ready";
  status.dataset.mode = m;
});
