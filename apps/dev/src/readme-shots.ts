import { createScene, type SceneOptions, sunAt } from "penumbra-light";

// The README's other example pages, each with the light that suits it.
// ?off renders the page unlit. Shot by hand into docs/images/readme-*.webp.
const SHOTS: Record<string, SceneOptions> = {
  // Late-afternoon sun through blinds across an article.
  article: {
    theme: "light",
    lights: [
      {
        type: "directional",
        ...sunAt(16),
        haze: 0.15,
        pattern: { shape: "window", size: 300, distance: 160, angle: 10 },
      },
      { type: "ambient", strength: 0.7 },
    ],
  },
  // A spotlight on the plan you want people to pick.
  pricing: {
    theme: "dark",
    night: 0.45,
    floor: { gloss: 0.35 },
    lights: [
      {
        type: "spot",
        x: 640,
        y: -40,
        height: 520,
        target: { x: 640, y: 420 },
        cone: 24,
        feather: 0.45,
        strength: 0.6,
        haze: 0.35,
        temperature: 4200,
        intensity: 1.4,
      },
      { type: "ambient", strength: 0.35 },
    ],
  },
};

const shot = document.body.dataset.shot ?? "";
if (new URLSearchParams(location.search).has("off") || !SHOTS[shot])
  document.body.setAttribute("data-ready", "");
else createScene(SHOTS[shot]).ready.then(() => document.body.setAttribute("data-ready", ""));
