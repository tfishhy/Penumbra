import { type LightInput, sunAt } from "penumbra-light";

/**
 * What the home page is lit by when it opens: a warm afternoon sun, and the
 * light of the rest of the sky (the hero's lamp comes with the scene). In a
 * file of its own, as the build writes its shadows into the page's head
 * (vite.config.ts), where they are there from the first paint.
 */
export const EVENING: LightInput[] = [
  { type: "directional", ...sunAt(15.5), strength: 0.55 },
  { type: "ambient", strength: 0.38 },
];
