import { createScene, PRESET_NAMES, type PresetName, type Quality } from "penumbra-light";

// Showcase pages for the lighting presets (roadmap 5.2).
//   presets.html?preset=sunset   one preset, lit over a small product page
//   presets.html?gallery=1       all of them side by side, one frame each
// Each preset brings its own page colours (CSS, keyed by data-preset), since
// a rig is tuned for the kind of page it would light.

const params = new URLSearchParams(location.search);
const quality = (params.get("quality") ?? "auto") as Quality;

const BLURBS: Record<PresetName, string> = {
  studio:
    "A large softbox at the top left, a weak fill and a bright room: even, clean product light.",
  "desk-lamp": "One warm lamp low over the corner of the page. Shadows lengthen as they leave it.",
  sunset: "A low, warm sun throwing long violet shadows through a little haze.",
  "neon-night": "A dark page between a magenta tube and a cyan one, each colouring its own side.",
  overcast: "No direct light, just a broad bright sky: shadows only where things touch.",
  gallery: "Three warm spots hung from above, pooling light down a dim wall.",
  aurora: "Four soft pools of colour that drift, and go slowly from one hue to the next.",
};

const status = document.querySelector<HTMLOutputElement>("#status");

if (params.has("gallery")) {
  // The gallery: a frame for each, a full page drawn at half size. Every
  // frame runs its own scene, the way real pages would.
  document.documentElement.dataset.preset = "gallery-page";
  document.body.innerHTML = "";
  const grid = document.createElement("main");
  grid.className = "gallery";
  for (const name of PRESET_NAMES) {
    const cell = document.createElement("figure");
    const frame = document.createElement("iframe");
    frame.title = name;
    frame.src = `presets.html?preset=${name}&embed=1&quality=${quality}`;
    const caption = document.createElement("figcaption");
    caption.textContent = name;
    cell.append(frame, caption);
    grid.append(cell);
  }
  document.body.append(grid);
} else {
  const asked = params.get("preset") as PresetName | null;
  const preset: PresetName = asked && PRESET_NAMES.includes(asked) ? asked : "studio";
  document.documentElement.dataset.preset = preset;
  if (params.has("embed")) document.documentElement.dataset.embed = "";

  const title = document.querySelector("#title");
  if (title) title.textContent = preset.replace("-", " ");
  const blurb = document.querySelector("#blurb");
  if (blurb) blurb.textContent = BLURBS[preset];
  const links = document.querySelector("#links");
  for (const name of PRESET_NAMES) {
    const a = document.createElement("a");
    a.href = `?preset=${name}`;
    a.textContent = name;
    if (name === preset) a.setAttribute("aria-current", "page");
    links?.append(a);
  }

  const renderer = params.get("renderer") === "css" ? "css" : "auto";
  const theme = params.get("theme") as "light" | "dark" | null;
  const scene = createScene({
    preset,
    quality,
    renderer,
    // Aurora suits either; this page is a dark one.
    ...(theme ? { theme } : preset === "aurora" && { theme: "dark" }),
  });
  // The page follows the preset's theme (neon-night is dark).
  document.documentElement.dataset.theme = scene.theme;
  (window as unknown as { penumbra: typeof scene }).penumbra = scene;
  void scene.ready.then((m) => {
    if (!status) return;
    status.textContent = m === "webgpu" ? "WebGPU" : "No WebGPU: CSS fallback";
    status.dataset.state = "ready";
    status.dataset.mode = m;
  });
}
