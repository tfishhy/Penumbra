import { createScene, type Quality } from "penumbra-light";

// Letters that cast shadows (roadmap 12.3). ?shape=box: the heading casts
// its box's shadow instead. ?wide: a large two-line heading.
// ?theme=dark.
const params = new URLSearchParams(location.search);
const theme = params.get("theme") === "dark" ? "dark" : "light";
if (theme === "dark") {
  document.body.style.background = "#14161c";
  document.body.style.color = "#e7e3dc";
  const poster = document.querySelector<HTMLElement>(".poster");
  if (poster) poster.style.background = "#1f222b";
}
if (params.get("shape") === "box")
  document.querySelector("#title")?.removeAttribute("data-depth-shape");

// ?wide: two lines, ~900 px across (roadmap 27.1).
if (params.has("wide")) {
  document.body.classList.add("wide");
  const title = document.querySelector<HTMLElement>("#title");
  // ?wide=word: its first word alone, in a box that just fits it.
  const word = params.get("wide") === "word";
  if (title) title.textContent = word ? "Light" : "Light that lands on your page";
  if (title && word) title.style.width = "auto";
}

const scene = createScene({
  theme,
  quality: (params.get("quality") ?? "high") as Quality,
  // A low sun from the upper left: long shadows down and to the right.
  lights: [
    { type: "directional", angle: 135, elevation: 30, softness: 0.3, strength: 0.6 },
    { type: "ambient" },
  ],
});
(window as unknown as { penumbra: typeof scene }).penumbra = scene;
const status = document.querySelector<HTMLOutputElement>("#status");
void scene.ready.then((m) => {
  if (!status) return;
  status.textContent = m === "webgpu" ? "WebGPU" : "No WebGPU: CSS fallback";
  status.dataset.state = "ready";
  status.dataset.mode = m;
});
