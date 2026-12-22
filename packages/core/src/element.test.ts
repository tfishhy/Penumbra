import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Scene, SceneOptions } from "./scene.ts";

// Vitest runs in Node: no DOM, and no DOM library either (the element only
// needs the custom-element contract). A small stand-in plays the browser's
// part: attributes, an inline style, a customElements registry, and the
// attributeChangedCallback reactions for observed attributes. The scene is
// mocked: what is tested is the mapping from the element to Scene calls,
// not rendering (the e2e spec covers that, on element.html).

const scenes: { options: SceneOptions; scene: Record<string, ReturnType<typeof vi.fn>> }[] = [];
vi.mock("./scene.ts", () => ({
  createScene: (options: SceneOptions) => {
    const scene = {
      setTheme: vi.fn(),
      setQuality: vi.fn(),
      setNight: vi.fn(),
      setPreset: vi.fn(),
      setFloor: vi.fn(),
      setLights: vi.fn(),
      destroy: vi.fn(),
    };
    scenes.push({ options, scene });
    return scene as unknown as Scene;
  },
}));

class FakeElement {
  #attrs = new Map<string, string>();
  style: Record<string, string> = {};
  getAttribute(name: string): string | null {
    return this.#attrs.get(name) ?? null;
  }
  setAttribute(name: string, value: string): void {
    const old = this.getAttribute(name);
    this.#attrs.set(name, value);
    this.#react(name, old, value);
  }
  removeAttribute(name: string): void {
    const old = this.getAttribute(name);
    this.#attrs.delete(name);
    this.#react(name, old, null);
  }
  // The browser calls attributeChangedCallback for observed attributes only.
  #react(name: string, old: string | null, value: string | null) {
    const self = this as unknown as {
      constructor: { observedAttributes?: string[] };
      attributeChangedCallback?: (n: string, o: string | null, v: string | null) => void;
    };
    if (self.constructor.observedAttributes?.includes(name)) {
      self.attributeChangedCallback?.(name, old, value);
    }
  }
}

const registry = new Map<string, CustomElementConstructor>();
type TestElement = InstanceType<typeof import("./element.ts").PenumbraSceneElement> & FakeElement;
let mod: typeof import("./element.ts");

beforeAll(async () => {
  vi.stubGlobal("HTMLElement", FakeElement);
  vi.stubGlobal("customElements", {
    get: (tag: string) => registry.get(tag),
    define: (tag: string, ctor: CustomElementConstructor) => {
      if (registry.has(tag)) throw new Error(`${tag} already defined`);
      registry.set(tag, ctor);
    },
  });
  // Imported after the stubs: the class extends HTMLElement when evaluated.
  mod = await import("./element.ts");
});

beforeEach(() => {
  scenes.length = 0;
});
afterEach(() => {
  vi.clearAllMocks();
});

/** A new element with these attributes (set before connection, as the parser does). */
function make(attrs: Record<string, string> = {}): TestElement {
  const el = new mod.PenumbraSceneElement() as TestElement;
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  return el;
}
const last = () => {
  const s = scenes.at(-1);
  if (!s) throw new Error("no scene");
  return s;
};

describe("registration", () => {
  it("defines <penumbra-scene> on import; define() is idempotent", () => {
    expect(registry.get("penumbra-scene")).toBe(mod.PenumbraSceneElement);
    expect(mod.define()).toBe(mod.PenumbraSceneElement);
    expect([...registry.keys()].sort()).toEqual(["penumbra-light", "penumbra-scene"]);
  });

  it("leaves a name that is already taken alone", () => {
    class Other {}
    registry.set("taken-scene", Other as unknown as CustomElementConstructor);
    expect(mod.define("taken-scene")).toBe(Other);
  });

  it("defines another tag with its own subclass", () => {
    const ctor = mod.define("my-scene");
    expect(ctor).not.toBe(mod.PenumbraSceneElement);
    expect(new (ctor as CustomElementConstructor)()).toBeInstanceOf(mod.PenumbraSceneElement);
  });
});

describe("attributes → options", () => {
  it("creates no scene until connected", () => {
    const el = make({ theme: "dark" });
    expect(scenes).toHaveLength(0);
    expect(el.scene).toBeNull();
  });

  it("maps every attribute, with itself as the root, and stays out of layout", () => {
    const el = make({
      theme: "dark",
      quality: "medium",
      night: "0.4",
      preset: "sunset",
      gloss: "0.5",
      transition: "300",
    });
    el.connectedCallback();
    expect(last().options).toEqual({
      root: el,
      theme: "dark",
      quality: "medium",
      night: 0.4,
      preset: "sunset",
      floor: { gloss: 0.5 },
    });
    expect(el.scene).toBe(last().scene);
    expect(el.style.display).toBe("contents");
  });

  it("passes the lights property; ignores unknown values; clamps; a bare night is 1", () => {
    const lights = [{ type: "point" as const, x: 10, y: 20 }];
    const el = make({ theme: "sepia", quality: "ultra", preset: "nope", night: "", gloss: "3" });
    el.lights = lights;
    el.connectedCallback();
    expect(last().options).toEqual({ root: el, night: 1, floor: { gloss: 1 }, lights });
  });

  it("reads nothing from absent attributes", () => {
    const el = make();
    el.connectedCallback();
    expect(last().options).toEqual({ root: el });
  });
});

describe("attribute changes → scene setters", () => {
  it("forwards each attribute to its setter", () => {
    const el = make();
    el.connectedCallback();
    const { scene } = last();
    el.setAttribute("theme", "auto");
    el.setAttribute("quality", "low");
    el.setAttribute("preset", "gallery");
    el.setAttribute("gloss", "0.25");
    el.setAttribute("night", "1");
    expect(scene.setTheme).toHaveBeenCalledWith("auto");
    expect(scene.setQuality).toHaveBeenCalledWith("low");
    expect(scene.setPreset).toHaveBeenCalledWith("gallery", { duration: 0 });
    expect(scene.setFloor).toHaveBeenCalledWith({ gloss: 0.25 });
    el.setAttribute("texture", "linen");
    expect(scene.setFloor).toHaveBeenLastCalledWith({ gloss: 0.25, texture: "linen" });
    el.removeAttribute("texture");
    expect(scene.setFloor).toHaveBeenLastCalledWith({ gloss: 0.25 });
    expect(scene.setNight).toHaveBeenCalledWith(1, { duration: 0 });
  });

  it("eases night, presets and lights over `transition` ms", () => {
    const el = make({ transition: "800" });
    el.connectedCallback();
    const { scene } = last();
    el.setAttribute("night", "0.7");
    expect(scene.setNight).toHaveBeenCalledWith(0.7, { duration: 800 });
    el.setAttribute("preset", "desk-lamp");
    expect(scene.setPreset).toHaveBeenCalledWith("desk-lamp", { duration: 800 });
    const lights = [{ type: "ambient" as const }];
    el.lights = lights;
    expect(scene.setLights).toHaveBeenCalledWith(lights, { duration: 800 });
    // Changing the duration alone sends nothing.
    el.setAttribute("transition", "100");
    expect(scene.setNight).toHaveBeenCalledTimes(1);
  });

  it("returns removed attributes to their defaults", () => {
    const el = make({ theme: "dark", quality: "high", night: "1", gloss: "1" });
    el.connectedCallback();
    const { scene } = last();
    for (const name of ["theme", "quality", "night", "gloss", "preset"]) el.removeAttribute(name);
    expect(scene.setTheme).toHaveBeenCalledWith("light");
    expect(scene.setQuality).toHaveBeenCalledWith("auto");
    expect(scene.setNight).toHaveBeenCalledWith(0, { duration: 0 });
    expect(scene.setFloor).toHaveBeenCalledWith({ gloss: 0 });
    expect(scene.setPreset).not.toHaveBeenCalled();
  });

  it("ignores invalid values", () => {
    const el = make();
    el.connectedCallback();
    const { scene } = last();
    el.setAttribute("theme", "sepia");
    el.setAttribute("night", "dusk");
    expect(scene.setTheme).not.toHaveBeenCalled();
    expect(scene.setNight).not.toHaveBeenCalled();
  });
});

describe("lifecycle", () => {
  it("destroys the scene on disconnect and builds a new one on reconnect", () => {
    const el = make();
    el.connectedCallback();
    const first = last().scene;
    el.disconnectedCallback();
    expect(first.destroy).toHaveBeenCalledOnce();
    expect(el.scene).toBeNull();
    // Changes while disconnected are kept for the next scene.
    el.setAttribute("night", "0.5");
    el.lights = [{ type: "ambient" }];
    expect(first.setNight).not.toHaveBeenCalled();
    el.connectedCallback();
    expect(scenes).toHaveLength(2);
    expect(last().options).toMatchObject({ night: 0.5, lights: [{ type: "ambient" }] });
  });
});
