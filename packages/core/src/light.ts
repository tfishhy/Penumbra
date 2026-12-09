/**
 * Lights. M1 has one kind: a directional light (a distant "sun").
 *
 * Angle convention: `angle` is the direction shadows are cast *toward*, in
 * CSS degrees: 0° = up, 90° = right, clockwise, as in `linear-gradient(135deg, …)`.
 * The default 135° casts shadows toward the bottom-right, i.e. the light
 * comes from the top-left, which is what UIs conventionally assume.
 */
export interface DirectionalLight {
  type: "directional";
  /** Direction shadows fall toward, CSS degrees (0 = up, clockwise). */
  angle: number;
  /** Height of the sun above the horizon in degrees: 90 = straight overhead (no offset). */
  elevation: number;
  /**
   * Apparent size of the light. The penumbra's Gaussian sigma is
   * `heightGap × softness`, so 0 gives razor-sharp shadows (clamped to a
   * minimum for anti-aliasing) and 1 gives a blur as wide as the gap.
   */
  softness: number;
  /** Darkness of a fully shadowed surface, 0..1. Real scenes have ambient fill, so < 1. */
  strength: number;
}

export const DEFAULT_LIGHT: DirectionalLight = {
  type: "directional",
  angle: 135,
  elevation: 40,
  softness: 0.6,
  strength: 0.4,
};

/**
 * How far a shadow moves sideways per unit of height gap, as a screen-space
 * vector (CSS px per px of height; screen y points down).
 *
 * Light arriving at elevation e drops by Δz while travelling Δz / tan(e)
 * sideways, so a slab Δz above a surface lands Δz · cot(e) away, along the
 * light's direction.
 */
export function shadowStep(light: DirectionalLight): [number, number] {
  const angle = (light.angle * Math.PI) / 180;
  // Clamp: at 0° elevation the shadow would be infinitely long.
  const elevation = (Math.min(Math.max(light.elevation, 1), 90) * Math.PI) / 180;
  const cot = Math.cos(elevation) / Math.sin(elevation);
  // CSS angle → screen vector: 0° = (0, -1) up, 90° = (1, 0) right.
  return [Math.sin(angle) * cot, -Math.cos(angle) * cot];
}
