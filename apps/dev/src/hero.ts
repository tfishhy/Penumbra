import { createScene, type SceneOptions, sunAt } from "penumbra-light";

// The README's images: one composed UI under a few moods, or unlit (?mood=off).
// ?mood=evening (default) | day | neon. Shot by hand into docs/images/hero-*.png.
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
  // Late-afternoon sun through a window.
  day: {
    theme: "light",
    lights: [
      {
        type: "directional",
        ...sunAt(16.5),
        haze: 0.25,
        pattern: { shape: "window", size: 260, distance: 120, angle: 12 },
      },
      { type: "ambient", strength: 0.5 },
    ],
  },
  // A pink and a cyan tube on a dark street.
  neon: {
    theme: "dark",
    night: 0.7,
    floor: { gloss: 0.45 },
    lights: [
      {
        type: "tube",
        x1: 80,
        y1: 660,
        x2: 860,
        y2: 660,
        height: 110,
        radius: 800,
        color: "#ff3fb4",
        intensity: 3,
      },
      {
        type: "tube",
        x1: 1230,
        y1: 40,
        x2: 1230,
        y2: 640,
        height: 110,
        radius: 900,
        color: "#2fd8ff",
        intensity: 3,
      },
      { type: "ambient", strength: 0.2 },
    ],
  },
};

const mood = new URLSearchParams(location.search).get("mood") ?? "evening";
document.documentElement.dataset.mood = mood;
const greeting: Record<string, string> = { day: "Good afternoon.", neon: "Good night." };
if (greeting[mood]) $("h1").textContent = greeting[mood];
if (mood === "off") document.body.setAttribute("data-ready", "");
else {
  $(".art").setAttribute("data-light", "");
  createScene(MOODS[mood]).ready.then(() => document.body.setAttribute("data-ready", ""));
}
