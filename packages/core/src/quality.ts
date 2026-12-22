/**
 * Quality presets. Shadows are low-frequency (smooth gradients), so lighting
 * can be computed at a fraction of the canvas resolution and upsampled.
 * Edges are always exact regardless (see fs_composite in shadows.wgsl).
 *
 *   high    lighting at full canvas resolution (1 texel per pixel)
 *   medium  ½ resolution: 1 lighting texel per 2×2 pixels, ~4× cheaper
 *   low     ¼ resolution: 1 texel per 4×4 pixels, ~16× cheaper; softens
 *           very small, sharp shadows a little
 *   auto    starts at medium, then moves between the three by measured GPU
 *           frame time (auto-quality.ts, loaded once there are frames to
 *           measure)
 */
export type Quality = "low" | "medium" | "high" | "auto";

/** A concrete resolution: what "auto" resolves to at any moment. */
export type QualityLevel = Exclude<Quality, "auto">;

export function lightingScale(quality: Quality): number {
  switch (quality) {
    case "high":
      return 1;
    case "low":
      return 0.25;
    default:
      return 0.5;
  }
}

/** Size of the lighting buffer for a canvas of the given size. Never 0. */
export function lightingSize(width: number, height: number, scale: number): [number, number] {
  return [Math.max(1, Math.ceil(width * scale)), Math.max(1, Math.ceil(height * scale))];
}
