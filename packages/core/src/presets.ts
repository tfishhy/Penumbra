/**
 * Lighting presets (roadmap 5.1): named, tuned rigs, so a page can look
 * finished with one word: `createScene({ preset: "sunset" })` or
 * `scene.setPreset("gallery")`.
 *
 * Lights that sit somewhere (lamps, softboxes, spots, tubes) are placed
 * relative to the viewport they are built for, in document px at the top
 * of the page, so `presetLights` takes the viewport's size. A preset can
 * also name a theme (neon-night is dark); an explicit `theme` option wins.
 */
import type { LightInput } from "./light.ts";
import type { Theme } from "./theme.ts";
import { sunAt } from "./time-of-day.ts";

export const PRESET_NAMES = [
  "studio",
  "desk-lamp",
  "sunset",
  "neon-night",
  "overcast",
  "gallery",
  "aurora",
] as const;
export type PresetName = (typeof PRESET_NAMES)[number];

export interface Preset {
  lights: LightInput[];
  /** The theme the rig is tuned for, if it needs one. */
  theme?: Theme;
}

/** A preset's rig for a viewport of this size (CSS px). */
export function presetLights(name: PresetName, view: { width: number; height: number }): Preset {
  const { width: w, height: h } = view;
  switch (name) {
    // A photo studio: a big softbox up and to the left (soft, contact-
    // hardening shadows), a faint fill sun from the other side so shadows
    // never go black, and a neutral sky.
    case "studio":
      return {
        lights: [
          {
            type: "area",
            x: w * 0.25,
            y: h * 0.15,
            width: w * 0.35,
            depth: 160,
            height: 420,
            strength: 0.6,
            radius: 0,
          },
          {
            type: "directional",
            angle: 225,
            elevation: 55,
            softness: 0.8,
            strength: 0.15,
            intensity: 0.3,
          },
          { type: "ambient", strength: 0.3 },
        ],
      };
    // One warm lamp over the top left, low enough for long shadows that fan
    // out from it, and fading toward the far corner.
    case "desk-lamp":
      return {
        lights: [
          {
            type: "point",
            x: w * 0.22,
            y: h * 0.2,
            height: 260,
            size: 30,
            radius: Math.hypot(w, h) * 1.1,
            strength: 0.7,
            color: "#ffd6a0",
            intensity: 1.1,
          },
          { type: "ambient", strength: 0.2 },
        ],
      };
    // A low, orange sun from the right, long soft shadows tinted violet, a
    // little haze.
    case "sunset":
      return {
        lights: [
          { type: "directional", ...sunAt(17.6), haze: 0.25, shadowColor: "#3a2a6a" },
          { type: "ambient", strength: 0.25, gradient: 0.5 },
        ],
      };
    // A dark page lit by two neon tubes, magenta and cyan, from opposite
    // sides; their shadows take each other's colour.
    case "neon-night":
      return {
        theme: "dark",
        lights: [
          ...(
            [
              [0.08, "#ff3fd0"],
              [0.92, "#2fe8ff"],
            ] as const
          ).map(
            ([f, color]): LightInput => ({
              type: "tube",
              x1: w * f,
              y1: h * 0.15,
              x2: w * f,
              y2: h * 0.85,
              height: 140,
              radius: w * 0.7,
              color,
              strength: 0.55,
              haze: 0.2,
            }),
          ),
          { type: "ambient", strength: 0.15 },
        ],
      };
    // A cloudy day: no sun, only a strong, bright sky. Shadows sit right
    // under each element, soft, deeper for taller ones.
    case "overcast":
      return {
        lights: [{ type: "ambient", strength: 0.75, spread: 0.45, gradient: 0.3 }],
      };
    // A gallery: spotlights from above, each pooling light on a third of
    // the page, the rest falling off into a dim room.
    case "gallery":
      return {
        lights: [0.2, 0.5, 0.8]
          .map(
            (f): LightInput => ({
              type: "spot",
              x: w * f,
              y: h * 0.05,
              target: { x: w * f, y: h * 0.45 },
              cone: 36,
              feather: 0.6,
              height: 520,
              strength: 0.3,
              color: "#fff1dc",
            }),
          )
          .concat([{ type: "ambient", strength: 0.3 }]),
      };
    // First light over the sea: peach and gold above, water and sky below, each
    // on its way to its neighbour. Four soft pools of colour over the page and the
    // cards on it, drifting.
    case "aurora":
      return {
        lights: [
          ...["#f96", "#fc5", "#5cb", "#6be"].map(
            (color, i, all): LightInput => ({
              type: "point",
              x: w * (i % 2 ? 0.9 : 0.1),
              y: h * (i > 1 ? 0.9 : 0.1),
              height: 420,
              radius: w * 0.3 + h * 0.6,
              color,
              colors: `${color}, ${all[i ^ 1]}`,
              colorsPeriod: 24,
              drift: w * 0.08,
              strength: 0.16,
            }),
          ),
          { type: "ambient", strength: 0.3 },
        ],
      };
  }
}
