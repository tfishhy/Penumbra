import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  createRenderer,
  createSSRApp,
  defineComponent,
  h,
  nextTick,
  type RendererOptions,
  reactive,
  type ShallowRef,
} from "vue";
import { renderToString } from "vue/server-renderer";
import type { Scene } from "./scene.ts";
import { Depth, DepthProvider, useScene } from "./vue.ts";

// Vitest runs these in Node: no DOM. Server rendering must work there, as
// in Nuxt, so the markup tests also prove nothing touches `document`
// during render. The provider's lifecycle is tested with a tiny in-memory
// renderer (Vue's createRenderer over plain objects) and a fake scene:
// what matters is which Scene methods it calls, not what they draw.

const fake = vi.hoisted(() => {
  const make = () => ({
    destroy: vi.fn(),
    setLights: vi.fn(),
    setLight: vi.fn(),
    setPreset: vi.fn(),
    setTheme: vi.fn(),
    setQuality: vi.fn(),
    setBounce: vi.fn(),
    setNight: vi.fn(),
    setGrounded: vi.fn(),
    setFloor: vi.fn(),
  });
  const state = { scene: make(), make };
  return state;
});
vi.mock("./scene.ts", () => ({ createScene: vi.fn(() => fake.scene) }));
const { createScene } = await import("./scene.ts");

beforeEach(() => {
  fake.scene = fake.make();
  vi.mocked(createScene).mockClear();
});

const ssr = (render: () => ReturnType<typeof h>) =>
  renderToString(createSSRApp(defineComponent({ render })));

describe("<Depth>", () => {
  it("renders the engine's data attributes on a div", async () => {
    const html = await ssr(() => h(Depth, { z: 8, class: "card" }, () => "Hi"));
    expect(html).toBe('<div data-depth="8" class="card">Hi</div>');
  });

  it("renders any element, with every attribute", async () => {
    const html = await ssr(() =>
      h(
        Depth,
        {
          as: "button",
          z: 4,
          material: "emissive",
          emission: "#7c5cff",
          animated: true,
          hover: 20,
          press: 2,
          bevel: 6,
          texture: "leather",
          curl: 12,
          shape: "alpha",
          light: true,
          backlight: "#ff3ea5",
          type: "button",
        },
        () => "Buy",
      ),
    );
    expect(html).toBe(
      '<button data-depth="4" data-material="emissive" data-emission="#7c5cff" data-depth-animated data-depth-hover="20" data-depth-press="2" data-bevel="6" data-texture="leather" data-curl="12" data-depth-shape="alpha" data-light data-backlight="#ff3ea5" type="button">Buy</button>',
    );
  });

  it("leaves out false flags and a light given as false", async () => {
    const html = await ssr(() =>
      h(Depth, { z: 0, animated: false, light: false, backlight: false }),
    );
    expect(html).toBe('<div data-depth="0"></div>');
  });
});

describe("<DepthProvider>", () => {
  it("renders its children on the server without creating a scene", async () => {
    const html = await ssr(() =>
      h(DepthProvider, { theme: "dark" }, () => h(Depth, { z: 2 }, () => "x")),
    );
    // The provider has no element of its own: its slot renders as a fragment.
    expect(html).toBe('<!--[--><div data-depth="2">x</div><!--]-->');
    expect(createScene).not.toHaveBeenCalled();
  });
});

// A renderer whose nodes are plain objects: enough to mount components.
interface Node {
  tag: string;
  text: string;
  children: Node[];
  parent: Node | null;
}
const node = (tag: string, text = ""): Node => ({ tag, text, children: [], parent: null });
const ops: RendererOptions<Node, Node> = {
  createElement: (tag) => node(tag),
  createText: (text) => node("#text", text),
  createComment: (text) => node("#comment", text),
  setText: (n, text) => {
    n.text = text;
  },
  setElementText: (n, text) => {
    n.children = [node("#text", text)];
  },
  insert: (child, parent, anchor) => {
    child.parent = parent;
    const at = anchor ? parent.children.indexOf(anchor) : -1;
    parent.children.splice(at < 0 ? parent.children.length : at, 0, child);
  },
  remove: (child) => {
    const siblings = child.parent?.children ?? [];
    siblings.splice(siblings.indexOf(child), 1);
    child.parent = null;
  },
  parentNode: (n) => n.parent,
  nextSibling: (n) => {
    const siblings = n.parent?.children ?? [];
    return siblings[siblings.indexOf(n) + 1] ?? null;
  },
  patchProp: () => {},
};
const { createApp } = createRenderer(ops);

/** Mounts a provider whose props come from `props` (reactive: change it to re-render). */
function mount(props: Record<string, unknown>) {
  let seen: ShallowRef<Scene | null> | undefined;
  const Child = defineComponent({
    setup() {
      // biome-ignore lint/correctness/useHookAtTopLevel: a Vue composable, called in setup()
      seen = useScene() as ShallowRef<Scene | null>;
      return () => h("span");
    },
  });
  const app = createApp({ render: () => h(DepthProvider, { ...props }, () => h(Child)) });
  app.mount(node("root"));
  return { app, scene: () => seen?.value };
}

describe("<DepthProvider> lifecycle", () => {
  it("creates one scene at mount with the given options and destroys it at unmount", () => {
    const lights = [{ type: "directional" as const, angle: 135 }];
    const { app, scene } = mount({ lights, theme: "dark", transition: 300 });
    expect(createScene).toHaveBeenCalledTimes(1);
    // Only the options given, without `transition` (not a scene option).
    expect(createScene).toHaveBeenCalledWith({ lights, theme: "dark" });
    expect(scene()).toBe(fake.scene);
    // The first render is the scene's starting state: nothing is re-sent.
    expect(fake.scene.setLights).not.toHaveBeenCalled();
    expect(fake.scene.setTheme).not.toHaveBeenCalled();
    app.unmount();
    expect(fake.scene.destroy).toHaveBeenCalledTimes(1);
    expect(scene()).toBeNull();
  });

  it("useScene() is null outside a provider", () => {
    let seen: ShallowRef<Scene | null> | undefined;
    createApp({
      setup() {
        // biome-ignore lint/correctness/useHookAtTopLevel: a Vue composable, called in setup()
        seen = useScene() as ShallowRef<Scene | null>;
        return () => h("span");
      },
    }).mount(node("root"));
    expect(seen?.value).toBeNull();
  });
});

describe("<DepthProvider> prop changes", () => {
  it("calls each setter when its prop changes", async () => {
    const props = reactive<Record<string, unknown>>({ theme: "light" });
    mount(props);
    const s = fake.scene;
    props.theme = "dark";
    props.quality = "low";
    props.preset = "sunset";
    props.light = { angle: 90 };
    props.bounce = false;
    props.grounded = true;
    props.floor = { gloss: 0.5 };
    await nextTick();
    expect(s.setTheme).toHaveBeenCalledWith("dark");
    expect(s.setQuality).toHaveBeenCalledWith("low");
    expect(s.setPreset).toHaveBeenCalledWith("sunset");
    expect(s.setLight).toHaveBeenCalledWith({ angle: 90 });
    expect(s.setBounce).toHaveBeenCalledWith(false);
    expect(s.setGrounded).toHaveBeenCalledWith(true);
    expect(s.setFloor).toHaveBeenCalledWith({ gloss: 0.5 });
  });

  it("eases lights and night over `transition` ms", async () => {
    const props = reactive<Record<string, unknown>>({ night: 0, transition: 400 });
    mount(props);
    props.night = 1;
    props.lights = [{ type: "cursor" }];
    await nextTick();
    expect(fake.scene.setNight).toHaveBeenCalledWith(1, { duration: 400 });
    expect(fake.scene.setLights).toHaveBeenCalledWith([{ type: "cursor" }], { duration: 400 });
    // Changing only the duration eases nothing.
    props.transition = 0;
    await nextTick();
    expect(fake.scene.setNight).toHaveBeenCalledTimes(1);
  });

  it("compares inline arrays and objects by value", async () => {
    const props = reactive<{ theme: "light" | "dark"; angle: number }>({
      theme: "light",
      angle: 135,
    });
    // A new array and object on every parent render, equal in value.
    const app = createApp({
      render: () =>
        h(DepthProvider, {
          theme: props.theme,
          lights: [{ type: "directional", angle: props.angle }],
          floor: { gloss: 0.4 },
        }),
    });
    app.mount(node("root"));
    props.theme = "dark"; // re-renders the parent: new inline values
    await nextTick();
    expect(fake.scene.setTheme).toHaveBeenCalledWith("dark");
    expect(fake.scene.setLights).not.toHaveBeenCalled();
    expect(fake.scene.setFloor).not.toHaveBeenCalled();
    props.angle = 90;
    await nextTick();
    expect(fake.scene.setLights).toHaveBeenCalledTimes(1);
    expect(fake.scene.setLights).toHaveBeenCalledWith([{ type: "directional", angle: 90 }], {
      duration: 0,
    });
  });
});
