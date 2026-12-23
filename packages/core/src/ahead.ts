import {
  BLOOM_MIN,
  bloomOf,
  EMISSIVE,
  isExtended,
  MATERIALS,
  materialId,
  parseColor,
  parseUnit,
} from "./material.ts";
import type { Features } from "./shadow-pass.ts";
import { isGlass, isTintedGlass, type Slab } from "./slab.ts";

/**
 * What the elements of a page need to be drawn, those that aren't to be seen
 * yet too: sections that fade in as they are scrolled to, closed dialogs,
 * what is skipped by `content-visibility`. Read from the markup alone, once
 * the page is lit, so that the shaders for them are compiled by the time they
 * appear: compiled then, their light came on after them.
 *
 * Returns the shaders' features that they ask for, and whether any glows
 * (bounce light). A page whose elements are all there compiles nothing more.
 */
export function ahead(root: Element): [needs: Partial<Features>, emitters: boolean] {
  const needs: Partial<Features> = {};
  let emitters = false;
  for (const el of root.querySelectorAll<HTMLElement>("[data-depth]")) {
    const d = el.dataset;
    const material = materialId(d.material);
    const look = Object.values(MATERIALS)[material];
    const transmission = parseUnit(d.transmission);
    const roughness = parseUnit(d.roughness);
    if (look && isExtended(look)) needs.matx = true;
    if (roughness !== undefined || (look && bloomOf(look) > BLOOM_MIN)) needs.bloom = true;
    if ((roughness ?? transmission ?? parseUnit(d.metalness)) !== undefined) needs.knobs = true;
    if (material === EMISSIVE) emitters = true;
    const slab: Slab = { x: 0, y: 0, width: 0, height: 0, radius: 0, z: 0, material };
    if (transmission !== undefined) slab.knobs = { transmission };
    if (isGlass(slab)) {
      needs.glass = true;
      slab.albedo = parseColor(getComputedStyle(el).backgroundColor) ?? [1, 1, 1];
      if (isTintedGlass(slab)) needs.tint = true;
    }
    if (Number(d.bevel) > 0) needs.bevel = true;
    if (d.texture) needs.texture = true;
    if (Number(d.depth) < 0) needs.well = true;
    if (/^(alpha|text|frame)$/.test(d.depthShape ?? "")) needs.mask = needs.frame = true;
    const light = d.light ?? d.backlight ?? d.lightHover;
    if (light !== undefined) {
      needs.hue = needs.shaped = true;
      // (Two colours have a space between them that is in no brackets.)
      if (d.lightColors !== undefined || /\s/.test(light.trim().replace(/\([^)]*\)/g, "")))
        needs.ends = true;
      if (d.lightChase !== undefined) needs.ends = true;
      if (d.glare !== undefined) needs.glare = true;
      // Its code, for when it is there.
      import("./element-light.ts").catch(() => {});
    }
  }
  return [needs, emitters];
}
