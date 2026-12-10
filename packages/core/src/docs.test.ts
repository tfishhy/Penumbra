import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import * as light from "./light.ts";
import { MATERIAL_NAMES } from "./material.ts";
import { PRESET_NAMES } from "./presets.ts";

// docs/api.md must show every light, material and preset, each with an
// image that exists (roadmap 5.3). Adding a light type or material without
// documenting it fails here.

const docs = new URL("../../../docs/", import.meta.url);
const api = readFileSync(new URL("api.md", docs), "utf8");

/** The rows of the "At a glance" table under a heading: name cell → image. */
function glance(heading: string): Map<string, string> {
  const start = api.indexOf(`### ${heading}`);
  const end = api.indexOf("\n### ", start + 1);
  const rows = new Map<string, string>();
  for (const line of api.slice(start, end < 0 ? undefined : end).split("\n")) {
    const name = /^\| `([^`]+)`/.exec(line)?.[1];
    const image = /<img src="([^"]+)"/.exec(line)?.[1];
    if (name && image) rows.set(name, image);
  }
  return rows;
}

describe("API docs", () => {
  it("shows every light type with an image", () => {
    const types = Object.entries(light)
      .filter(([key]) => /^DEFAULT_.*LIGHT$/.test(key))
      .map(([, value]) => (value as { type: string }).type);
    expect(types.length).toBeGreaterThanOrEqual(9);
    const rows = glance("Lights");
    for (const type of types) expect(rows.has(type), type).toBe(true);
  });

  it("shows every material with an image", () => {
    const rows = glance("Materials");
    for (const name of MATERIAL_NAMES) expect(rows.has(name), name).toBe(true);
  });

  it("names every preset", () => {
    for (const name of PRESET_NAMES) expect(api).toContain(`"${name}"`);
  });

  it("links only images that exist", () => {
    const images = [...api.matchAll(/(?:src|href)="(images\/[^"]+)"|\]\((images\/[^)]+)\)/g)].map(
      (m) => m[1] ?? m[2] ?? "",
    );
    expect(images.length).toBeGreaterThanOrEqual(40);
    for (const image of images) expect(existsSync(new URL(image, docs)), image).toBe(true);
  });
});
