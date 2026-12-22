import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Scene } from "./scene.ts";

// Vitest runs these in Node: no DOM. The actions only touch their node's
// attributes and call createScene, so a stand-in element (a Map of
// attributes) and a mocked createScene that records calls are enough.

const calls: [string, ...unknown[]][] = [];
const created: unknown[] = [];
const setters = [
  "setLights",
  "setLight",
  "setPreset",
  "setTheme",
  "setQuality",
  "setBounce",
  "setNight",
  "setGrounded",
  "setFloor",
  "destroy",
];
const fakeScene = Object.fromEntries(
  setters.map((name) => [name, (...args: unknown[]) => calls.push([name, ...args])]),
) as unknown as Scene;
vi.mock("./scene.ts", () => ({
  createScene: (options: unknown) => {
    created.push(options);
    return fakeScene;
  },
}));

const { depth, scene } = await import("./svelte.ts");

function element() {
  const attrs = new Map<string, string>();
  const node = {
    attrs,
    hasAttribute: (n: string) => attrs.has(n),
    getAttribute: (n: string) => attrs.get(n) ?? null,
    setAttribute: (n: string, v: string) => attrs.set(n, v),
    removeAttribute: (n: string) => attrs.delete(n),
  };
  return node as typeof node & HTMLElement;
}

beforeEach(() => {
  calls.length = 0;
  created.length = 0;
});

describe("use:scene", () => {
  it("creates a scene rooted at the node, without the action's own options", () => {
    const node = element();
    const onscene = vi.fn();
    scene(node, { theme: "dark", transition: 300, onscene });
    expect(created).toEqual([{ theme: "dark", root: node }]);
    expect(onscene).toHaveBeenCalledWith(fakeScene);
    expect(calls).toEqual([]); // the first state goes to createScene, uneased
  });

  it("forwards only the options that changed, by value", () => {
    const action = scene(element(), { lights: [{ type: "cursor" }], night: 0 });
    action.update?.({ lights: [{ type: "cursor" }], night: 0 }); // new objects, same values
    expect(calls).toEqual([]);
    action.update?.({
      lights: [{ type: "point", x: 1, y: 2 }],
      night: 1,
      theme: "dark",
      quality: "low",
      bounce: false,
      grounded: true,
      floor: { gloss: 0.5 },
      light: { angle: 90 },
      preset: "studio",
    });
    expect(calls).toEqual([
      ["setLights", [{ type: "point", x: 1, y: 2 }], { duration: 0 }],
      ["setLight", { angle: 90 }],
      ["setPreset", "studio"],
      ["setTheme", "dark"],
      ["setQuality", "low"],
      ["setBounce", false],
      ["setNight", 1, { duration: 0 }],
      ["setGrounded", true],
      ["setFloor", { gloss: 0.5 }],
    ]);
  });

  it("eases lights and night over `transition`, and leaves the scene alone when an option goes away", () => {
    const action = scene(element(), { night: 0, theme: "dark" });
    action.update?.({ night: 0.8, transition: 500 });
    expect(calls).toEqual([["setNight", 0.8, { duration: 500 }]]);
  });

  it("destroys the scene and reports null on destroy", () => {
    const onscene = vi.fn();
    const action = scene(element(), { onscene });
    action.destroy?.();
    expect(calls).toEqual([["destroy"]]);
    expect(onscene).toHaveBeenLastCalledWith(null);
  });
});

describe("use:depth", () => {
  it("writes the engine's data attributes", () => {
    const node = element();
    depth(node, {
      z: 8,
      material: "gloss",
      hover: 12,
      press: 2,
      bevel: 6,
      texture: "leather",
      curl: 12,
      shape: "text",
      light: true,
      backlight: "#f0f",
      emission: "#7c5cff",
      animated: true,
      text: "engraved",
    });
    expect(Object.fromEntries(node.attrs)).toEqual({
      "data-depth": "8",
      "data-material": "gloss",
      "data-emission": "#7c5cff",
      "data-depth-animated": "",
      "data-depth-hover": "12",
      "data-depth-press": "2",
      "data-bevel": "6",
      "data-texture": "leather",
      "data-curl": "12",
      "data-depth-shape": "text",
      "data-light": "",
      "data-backlight": "#f0f",
      "data-depth-text": "engraved",
    });
  });

  it("updates, removes what went away, and takes a bare number", () => {
    const node = element();
    const action = depth(node, { z: 8, material: "gloss", light: "#f80" });
    action.update?.({ z: 24, light: false });
    expect(Object.fromEntries(node.attrs)).toEqual({ "data-depth": "24" });
    action.update?.(4);
    expect(Object.fromEntries(node.attrs)).toEqual({ "data-depth": "4" });
  });

  it("writes nothing when nothing changed", () => {
    const node = element();
    const action = depth(node, { z: 8, text: true });
    const set = vi.spyOn(node, "setAttribute");
    action.update?.({ z: 8, text: true });
    expect(set).not.toHaveBeenCalled();
  });

  it("removes its attributes on destroy, leaving the rest", () => {
    const node = element();
    node.setAttribute("class", "card");
    const action = depth(node, { z: 8, hover: 16, backlight: true });
    action.destroy?.();
    expect(Object.fromEntries(node.attrs)).toEqual({ class: "card" });
  });
});
