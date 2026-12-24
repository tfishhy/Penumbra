import { beforeAll, describe, expect, it } from "vitest";
import { glowEdges, materialEdge, nearShadow, type OwnLight } from "./css-near.ts";
import { edgeLight, type LampBox, lampShadow, landing, loadBeams } from "./css-renderer.ts";
import { DEFAULT_AREA_LIGHT, type Light } from "./light.ts";

beforeAll(loadBeams);
const TOOLS = { lampShadow, landing };
const card = (cx: number, cy = 100): LampBox => ({
  cx,
  cy,
  halfW: 50,
  halfH: 40,
  z: 12,
  receiverZ: 0,
  opacity: 1,
  rim: 0.6,
});
const violet = { x: 200, y: 60, w: 100, h: 80, color: [0.5, 0.25, 1] };
const alphaOf = (s = "") => Number(/\/ ([\d.]+)\)/.exec(s)?.[1]);
/** An element that holds nothing but itself. */
const element = () => {
  const el = { contains: (other: unknown) => other === el };
  return el as unknown as Element;
};
const light: Light = {
  ...DEFAULT_AREA_LIGHT,
  x: 250,
  y: 100,
  width: 100,
  depth: 80,
  height: 48,
  radius: 380,
  strength: 0.5,
  intensity: 1.2,
  color: "#ff7a3d",
};

describe("what glows and its neighbours, without WebGPU", () => {
  it("lights the edge that faces an emissive element, in its colour", () => {
    // To its right: an inset shadow moved right shows on the left edge.
    expect(glowEdges(card(370), [violet], 1)[0]).toMatch(/^inset 1.5px 0px 3px rgb\(128 64 255/);
    expect(glowEdges(card(130), [violet], 1)[0]).toMatch(/^inset -1.5px 0px 3px/);
  });
  it("fades with the way there, and off a corner", () => {
    const near = alphaOf(glowEdges(card(370), [violet], 1)[0]);
    expect(near).toBeGreaterThan(2 * alphaOf(glowEdges(card(405), [violet], 1)[0]) * 0.9);
    expect(alphaOf(glowEdges(card(364, 195), [violet], 1)[0])).toBeLessThan(near / 1.5);
    expect(glowEdges(card(700), [violet], 1)).toEqual([]);
    expect(glowEdges(card(250), [violet], 1)).toEqual([]); // on it
  });
  it("throws a neighbour's shadow away from an element that is a light", () => {
    const own: OwnLight[] = [{ el: element(), light }];
    const list = nearShadow(TOOLS, element(), card(380), own, [], 1);
    expect(list).toMatch(/^[\d.]+px 0px/);
    expect(list).toContain("rgb(255 122 61 /");
  });
  it("leaves the light itself, and what stands on it, out", () => {
    const own: OwnLight[] = [{ el: element(), light }];
    expect(nearShadow(TOOLS, own[0]?.el as Element, card(250), own, [], 1)).toBe("");
  });
  it("takes less away where another light shines too", () => {
    const own: OwnLight[] = [{ el: element(), light }];
    const lamp = { type: "point", x: 380, y: 100, height: 120, radius: 0, size: 24 } as const;
    const more = [{ ...lamp, intensity: 1, strength: 0.6, color: "#fff" }] as unknown as Light[];
    const alone = alphaOf(nearShadow(TOOLS, element(), card(380), own, [], 1));
    const among = alphaOf(nearShadow(TOOLS, element(), card(380), own, [], 1, more));
    expect(among).toBeLessThan(0.8 * alone);
  });
  it("lights an edge in the lamp's colour, as well as its material catches light", () => {
    expect(edgeLight(1, 0, 1, "#803000")).toContain("rgb(255 96 0 /");
    const edge = (rim: number) =>
      alphaOf(/inset.*/.exec(lampShadow({ ...card(380), rim }, [light], null))?.[0]);
    expect(edge(0.3)).toBeCloseTo(edge(0.6) / 2, 1);
    expect(lampShadow({ ...card(380), rim: 0 }, [light], null)).not.toContain("inset");
  });
  it("lets the light out along the edge of acrylic, in its own hue", () => {
    const edge = (more: object, lights: Light[]) =>
      materialEdge(TOOLS, { of: more, color: [0.4, 0.1, 0.1] }, card(380), lights, null, null);
    const white = { ...light, color: "#fff" };
    expect(edge({ edgeGlow: 1.2 }, [white])).toMatch(/^inset 0 0 6px 2px rgb\(255 64 64/);
    expect(edge({ velvet: 1.6 }, [white])).toMatch(/^inset 0 0 4.4px/);
    expect(edge({}, [white])).toBeNull();
    expect(edge({ edgeGlow: 1.2 }, [])).toBeNull();
    // Out of the light's reach.
    expect(edge({ edgeGlow: 1.2 }, [{ ...white, x: -900 }])).toBeNull();
  });
  it("says how much of a light gets somewhere", () => {
    expect(landing(light, 250, 100, null, null)).toBe(1);
    expect(landing(light, 500, 100, null, null)).toBeLessThan(0.8);
    expect(landing(light, 900, 100, null, null)).toBe(0);
  });
});
