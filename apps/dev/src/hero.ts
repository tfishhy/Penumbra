import { createScene, type SceneOptions } from "penumbra-light";

// The README's hero image: a dashboard under an evening lamp, or unlit
// (?mood=off). Shot by hand into docs/images/hero-*.webp.
const $ = <T extends Element>(s: string) => document.querySelector(s) as T;
const art = $<HTMLCanvasElement>(".art").getContext("2d");
if (art) {
  const g = art.createLinearGradient(0, 0, 64, 64);
  g.addColorStop(0, "#ff9a3d");
  g.addColorStop(1, "#c2306b");
  art.fillStyle = g;
  art.fillRect(0, 0, 64, 64);
}

const MOODS: Record<string, SceneOptions> = {
  // A warm lamp above the cards; the album art glows on its card.
  evening: {
    theme: "dark",
    night: 0.78,
    floor: { gloss: 0.3 },
    lights: [
      {
        type: "point",
        x: 740,
        y: 230,
        height: 220,
        size: 40,
        radius: 900,
        temperature: 2600,
        intensity: 2.2,
        glare: 0.4,
      },
      {
        type: "point",
        x: 1220,
        y: 640,
        height: 200,
        size: 40,
        radius: 700,
        color: "#7aa7ff",
        intensity: 0.6,
      },
      { type: "ambient", strength: 0.3 },
    ],
  },
};

const mood = new URLSearchParams(location.search).get("mood") ?? "evening";
document.documentElement.dataset.mood = mood;
if (mood === "off") document.body.setAttribute("data-ready", "");
else {
  $(".art").setAttribute("data-light", "");
  createScene(MOODS[mood]).ready.then(() => document.body.setAttribute("data-ready", ""));
}
