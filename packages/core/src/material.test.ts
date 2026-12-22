import { describe, expect, it } from "vitest";
import {
  bloomOf,
  hasKnobs,
  isExtended,
  lightThrough,
  MATERIAL_FLOATS,
  MATERIAL_NAMES,
  MATERIALS,
  MAX_MATERIALS,
  materialId,
  packMaterialSlot,
  packMaterials,
  parseColor,
  parseUnit,
  shadowOpacity,
} from "./material.ts";

describe("materialId", () => {
  it("maps names to table indices, case- and space-insensitively", () => {
    expect(materialId("matte")).toBe(0);
    expect(materialId(" Glass ")).toBe(MATERIAL_NAMES.indexOf("glass"));
  });
  it("falls back to matte for unknown or missing names", () => {
    expect(materialId("unobtainium")).toBe(0);
    expect(materialId(undefined)).toBe(0);
  });
});

describe("packMaterials", () => {
  it("lays out each material as two vec4s in name order", () => {
    const data = packMaterials();
    const i = MATERIAL_NAMES.indexOf("glass") * MATERIAL_FLOATS;
    const g = MATERIALS.glass;
    expect(Array.from(data.slice(i, i + 8))).toEqual(
      [g.rim, g.bevel, g.sheen, g.shininess, g.metal, g.transmission, g.fresnel, g.emission].map(
        Math.fround,
      ),
    );
  });
  it("packs the extended knobs (translucency in c.z; subsurface, edge glow, velvet, iridescence in d)", () => {
    const data = packMaterials();
    const i = MATERIAL_NAMES.indexOf("paper") * MATERIAL_FLOATS;
    expect(data[i + 12]).toBeCloseTo(MATERIALS.paper.subsurface ?? 0);
    expect(Array.from(data.slice(i + 13, i + 16))).toEqual([0, 0, 0]);
    expect(MATERIAL_NAMES.length).toBeLessThanOrEqual(MAX_MATERIALS);
  });
  it("marks only materials with extended terms as extended (MATX)", () => {
    expect(isExtended(MATERIALS.paper)).toBe(true);
    expect(isExtended(MATERIALS.acrylic)).toBe(true);
    expect(isExtended(MATERIALS.velvet)).toBe(true);
    expect(isExtended(MATERIALS.iridescent)).toBe(true);
    expect(isExtended(MATERIALS.translucent)).toBe(true);
    expect(isExtended(MATERIALS.brushed)).toBe(true); // its grooves (brushLines)
  });
  it("lets light through glass (transmission) and translucent bodies (translucency)", () => {
    expect(lightThrough(MATERIALS.matte)).toBe(0);
    expect(lightThrough(MATERIALS.glass)).toBe(MATERIALS.glass.transmission);
    expect(lightThrough(MATERIALS.translucent)).toBe(MATERIALS.translucent.translucency);
    const data = packMaterials();
    const i = MATERIAL_NAMES.indexOf("translucent") * MATERIAL_FLOATS;
    expect(data[i + 10]).toBeCloseTo(MATERIALS.translucent.translucency ?? 0);
    for (const name of [
      "matte",
      "gloss",
      "metal",
      "glass",
      "frosted",
      "emissive",
      "plastic",
      "chrome",
    ] as const) {
      expect(isExtended(MATERIALS[name])).toBe(false);
    }
  });
  it("packs per-element knobs above the table index, 6 bits each", () => {
    expect(packMaterialSlot(3)).toBe(3);
    expect(packMaterialSlot(3, {})).toBe(3);
    const slot = packMaterialSlot(5, { roughness: 0, metalness: 1, transmission: 0.5 });
    expect(slot % 16).toBe(5);
    const code = Math.floor(slot / 16);
    expect(code & 63).toBe(1); // roughness 0 → 1 + 0
    expect((code >> 6) & 63).toBe(63); // metalness 1 → 1 + 62
    expect((code >> 12) & 63).toBe(32); // transmission 0.5 → 1 + 31
    expect(
      Number.isInteger(
        Math.fround(packMaterialSlot(15, { roughness: 1, metalness: 1, transmission: 1 })),
      ),
    ).toBe(true);
    expect(hasKnobs(undefined)).toBe(false);
    expect(hasKnobs({})).toBe(false);
    expect(hasKnobs({ roughness: 0.3 })).toBe(true);
  });
  it("blooms sharp highlights (chrome), barely soft ones, and not matte", () => {
    expect(bloomOf(MATERIALS.chrome)).toBeCloseTo(1);
    expect(bloomOf(MATERIALS.gloss)).toBeGreaterThan(0.02);
    expect(bloomOf(MATERIALS.gloss)).toBeLessThan(0.1);
    expect(bloomOf(MATERIALS.matte)).toBe(0);
    expect(bloomOf(MATERIALS.plastic)).toBe(0);
  });
  it("only the emissive material emits", () => {
    for (const name of MATERIAL_NAMES) {
      expect(MATERIALS[name].emission > 0).toBe(name === "emissive");
    }
  });
  it("only glass-like materials let light through", () => {
    expect(MATERIALS.matte.transmission).toBe(0);
    expect(MATERIALS.glass.transmission).toBeGreaterThan(MATERIALS.frosted.transmission);
  });
});

describe("parseColor", () => {
  it("parses computed-style rgb() and rgba(), both syntaxes", () => {
    expect(parseColor("rgb(255, 0, 51)")).toEqual([1, 0, 0.2]);
    expect(parseColor("rgba(0, 255, 0, 0.5)")).toEqual([0, 1, 0]);
    expect(parseColor("rgb(0 0 255 / 50%)")).toEqual([0, 0, 1]);
  });
  it("parses short and long hex", () => {
    expect(parseColor("#fff")).toEqual([1, 1, 1]);
    expect(parseColor("#7c5cff")).toEqual([0x7c / 255, 0x5c / 255, 1]);
  });
  it("treats fully transparent and unknown forms as no colour", () => {
    expect(parseColor("rgba(0, 0, 0, 0)")).toBeNull();
    expect(parseColor("transparent")).toBeNull();
    expect(parseColor("")).toBeNull();
  });
});

describe("shadowOpacity (roadmap 25.2: the GPU's and the fallback's)", () => {
  it("is the material's, or the element's own transmission", () => {
    expect(shadowOpacity(MATERIALS.matte)).toBe(1);
    expect(shadowOpacity(MATERIALS.glass)).toBeCloseTo(1 - lightThrough(MATERIALS.glass), 6);
    expect(shadowOpacity(MATERIALS.glass, 0.2)).toBeCloseTo(0.8, 6);
    expect(shadowOpacity(MATERIALS.matte, 0.5)).toBeCloseTo(0.5, 6);
    expect(shadowOpacity(MATERIALS.matte, 2)).toBe(0); // clamped
  });
  it("never blocks more than a translucent material lets through, nor for an emitter", () => {
    const t = MATERIALS.translucent.translucency ?? 0;
    expect(t).toBeGreaterThan(0);
    expect(shadowOpacity(MATERIALS.translucent, 0)).toBeCloseTo(1 - t, 6);
    expect(shadowOpacity(MATERIALS.emissive, 0)).toBe(0);
  });
  it("parses a knob as a number or a percentage", () => {
    expect(parseUnit("0.2")).toBe(0.2);
    expect(parseUnit("40%")).toBeCloseTo(0.4, 6);
    expect(parseUnit("1.5")).toBe(1);
    expect(parseUnit("x")).toBeUndefined();
    expect(parseUnit(undefined)).toBeUndefined();
  });
});
