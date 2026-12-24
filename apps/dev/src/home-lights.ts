import { type LightInput, sunAt } from "penumbra-light";

/**
 * What the home page and its playground are lit by, besides their own lamps.
 *
 * The page opens on the day. Its light is in a file of its own, as the build
 * writes its shadows into the page's head (vite.config.ts), where they are
 * there from the first paint.
 */
export const DAY: LightInput[] = [
  { type: "directional", ...sunAt(14.5), strength: 0.52 },
  { type: "ambient", strength: 0.38 },
];

/** The last sun: low and orange, in a room that is getting dark. The lamps do the rest. */
export const EVENING: LightInput[] = [
  { type: "directional", ...sunAt(17.6), strength: 0.5, color: "#ffab66", intensity: 0.85 },
  { type: "ambient", strength: 0.32, color: "#c9b6e8" },
];
export const EVENING_NIGHT = 0.2;
