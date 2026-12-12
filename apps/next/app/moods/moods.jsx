"use client";
import { sunAt } from "penumbra-light";
import { Depth, DepthProvider } from "penumbra-light/react";
import { useState } from "react";
import { Status } from "../status.jsx";

// Three moods from docs/recipes.md, each a set of scene options. Switching
// eases the lights and night over `transition` ms (setLights / setNight with
// a duration, through <DepthProvider>); theme and floor switch at once.
// Positions are in document px: the stage below is a fixed 900 px wide, so
// the lamp and the tube sit where the layout puts the cards.
export const MOODS = {
  morning: {
    label: "Morning",
    theme: "light",
    night: 0,
    floor: { gloss: 0 },
    lights: [
      { type: "directional", ...sunAt(8.5) },
      { type: "ambient", strength: 0.3 },
    ],
  },
  desk: {
    label: "Desk at night",
    theme: "dark",
    night: 0.85,
    floor: { gloss: 0.35 },
    lights: [
      {
        type: "point",
        x: 320,
        y: 150,
        height: 240,
        size: 34,
        radius: 1100,
        color: "#ffc58a",
        intensity: 1.2,
        warmth: 0.6,
        glare: 0.35,
      },
      { type: "ambient", strength: 0.2 },
    ],
  },
  neon: {
    label: "Neon street",
    theme: "dark",
    night: 0.9,
    floor: { gloss: 0.9 },
    lights: [
      {
        type: "tube",
        x1: 120,
        y1: 110,
        x2: 820,
        y2: 110,
        height: 120,
        color: "#29e0ff",
        intensity: 1.3,
        pulse: 0.2,
      },
      { type: "ambient", strength: 0.2 },
    ],
  },
};

export function Moods() {
  const [name, setName] = useState("morning");
  const { label, ...options } = MOODS[name];
  return (
    <DepthProvider {...options} quality="medium" transition={1200}>
      <div className={`moods ${options.theme}`} data-mood={name}>
        <header className="bar">
          <strong>One page, three moods</strong>
          <nav>
            {Object.entries(MOODS).map(([key, mood]) => (
              <Depth
                as="button"
                z={key === name ? 1 : 4}
                hover={8}
                press={1}
                key={key}
                id={`mood-${key}`}
                className="button"
                aria-pressed={key === name}
                onClick={() => setName(key)}
              >
                {mood.label}
              </Depth>
            ))}
          </nav>
          <Status />
        </header>
        <main className="stage">
          <Depth z={12} material="gloss" className="card" id="card">
            <h2>{label}</h2>
            <p>The same markup, lit three ways.</p>
          </Depth>
          <Depth z={24} material="glass" className="card glass" id="glass">
            <h2>Glass</h2>
            <p>Higher, so its shadow is longer and softer.</p>
          </Depth>
        </main>
      </div>
    </DepthProvider>
  );
}
