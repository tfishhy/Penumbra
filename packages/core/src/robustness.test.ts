import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Light } from "./light.ts";
import type { Renderer } from "./renderer.ts";

// Robustness paths that need a browser to happen for real (a lost GPU
// device, a CSP that forbids blob workers, too many lights). Vitest runs in
// Node with no DOM or GPU, so the renderers are replaced with fakes that
// record what the scene asks of them. The e2e suite (robust.spec.ts,
// worker.spec.ts) runs the real thing.

/** A renderer that records its calls; `lose()` resolves its `lost`. */
function fakeRenderer(kind: string) {
  let lose: (lost: boolean) => void = () => {};
  const calls: { kind: string; night?: number; lights?: readonly Light[]; destroyed: boolean } = {
    kind,
    destroyed: false,
  };
  const renderer: Renderer = {
    lost: new Promise<boolean>((resolve) => (lose = resolve)),
    setLights: (lights) => {
      calls.lights = lights;
    },
    setNight: (night) => {
      calls.night = night;
    },
    setQuality: () => {},
    setBounce: () => {},
    setGrounded: () => {},
    setGloss: () => {},
    setSlabs: () => {},
    stats: () => {
      throw new Error("unused");
    },
    refresh: () => {},
    destroy: () => {
      calls.destroyed = true;
    },
  };
  return { renderer, calls, lose: (lost: boolean) => lose(lost) };
}

const made: ReturnType<typeof fakeRenderer>[] = [];
let startWorker: () => Worker = () => {
  throw new Error("unset");
};

vi.mock("./overlay.ts", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./overlay.ts")>()),
  createOverlay: () => ({ device: {}, format: "bgra8unorm", canvas: {} }),
  createOverlayCanvas: () => ({ remove() {}, transferControlToOffscreen: () => ({}) }),
}));
let deviceDestroyed = false;
vi.mock("./gpu-device.ts", () => ({
  requestDevice: async () => ({ destroy: () => (deviceDestroyed = true) }),
}));
vi.mock("./gpu-renderer.ts", () => ({
  createGpuRenderer: () => {
    const fake = fakeRenderer("webgpu");
    made.push(fake);
    return fake.renderer;
  },
}));
vi.mock("./css-renderer.ts", () => ({
  createCssRenderer: () => {
    const fake = fakeRenderer("css");
    made.push(fake);
    return fake.renderer;
  },
}));
vi.mock("./worker-inline.ts", () => ({ startWorker: () => startWorker() }));

const { createScene } = await import("./scene.ts");
const { createWorkerRenderer } = await import("./worker-renderer.ts");
const { dropWarner } = await import("./shadow-pass.ts");

const root = { querySelectorAll: () => [] } as unknown as Element;
const until = async (check: () => boolean) => {
  for (let i = 0; i < 50 && !check(); i++) await new Promise((r) => setTimeout(r, 1));
  expect(check()).toBe(true);
};

beforeEach(() => {
  made.length = 0;
  deviceDestroyed = false;
  vi.stubGlobal("navigator", { gpu: {} }); // a browser with WebGPU
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("a lost GPU device", () => {
  it("falls back to the CSS renderer, keeping the scene's settings", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const scene = createScene({
      root,
      night: 0.4,
      lights: [{ type: "point", x: 100, y: 80, color: "#ff8a1f" }],
    });
    expect(await scene.ready).toBe("webgpu");
    expect(scene.gpu).not.toBeNull();
    const [gpu] = made;
    gpu?.lose(true);
    await until(() => scene.mode === "css");
    expect(gpu?.calls.destroyed).toBe(true);
    expect(scene.gpu).toBeNull();
    const css = made[1];
    expect(css?.calls.kind).toBe("css");
    expect(css?.calls.night).toBe(0.4);
    expect(css?.calls.lights?.[0]).toMatchObject({ type: "point", x: 100, color: "#ff8a1f" });
    // Later changes reach the fallback.
    scene.setNight(0.8);
    expect(css?.calls.night).toBe(0.8);
    scene.destroy();
    expect(css?.calls.destroyed).toBe(true);
  });

  it('becomes "none" with renderer "webgpu", which never falls back', async () => {
    const scene = createScene({ root, renderer: "webgpu" });
    await scene.ready;
    made[0]?.lose(true);
    await until(() => scene.mode === "none");
    expect(made).toHaveLength(1);
  });

  it("does nothing when the device was released by destroy()", async () => {
    const scene = createScene({ root });
    await scene.ready;
    made[0]?.lose(false);
    await new Promise((r) => setTimeout(r, 5));
    expect(scene.mode).toBe("webgpu");
    expect(made).toHaveLength(1);
  });
});

describe("a browser without WebGPU", () => {
  it("uses the CSS renderer without asking for a device", async () => {
    vi.stubGlobal("navigator", {});
    const scene = createScene({ root });
    expect(await scene.ready).toBe("css");
    expect(made.map((m) => m.calls.kind)).toEqual(["css"]);
  });
});

describe("a scene destroyed while it starts", () => {
  it("gives the device back", async () => {
    const scene = createScene({ root });
    scene.destroy();
    expect(await scene.ready).toBe("none");
    expect(made).toHaveLength(0);
    expect(deviceDestroyed).toBe(true);
  });
});

describe("a worker that can't start", () => {
  beforeEach(() => {
    vi.stubGlobal("Worker", class {});
    vi.stubGlobal(
      "HTMLCanvasElement",
      class {
        transferControlToOffscreen() {}
      },
    );
    vi.stubGlobal("document", {
      createElement: () => ({ remove: () => {} }), // the scene's own <style>
      head: { append: () => {} },
      body: { append() {} },
      querySelector: () => null,
      addEventListener() {},
      removeEventListener() {},
    });
    startWorker = () => {
      // What `new Worker(blobUrl)` does under a CSP without worker-src blob:.
      throw new DOMException("Refused to create a worker", "SecurityError");
    };
  });

  it("resolves to null instead of throwing", async () => {
    expect(await createWorkerRenderer({ root, quality: "medium" })).toBeNull();
  });

  it("leaves the scene on the main-thread WebGPU renderer", async () => {
    const scene = createScene({ root, worker: true });
    expect(await scene.ready).toBe("webgpu");
    expect(scene.gpu).not.toBeNull(); // the main-thread overlay, not a worker
  });
});

describe("dropWarner", () => {
  it("warns once, naming how many lights were dropped", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const warnDropped = dropWarner();
    warnDropped(0);
    expect(warn).not.toHaveBeenCalled();
    warnDropped(3);
    warnDropped(3);
    warnDropped(5);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0]?.[0]).toMatch(/3 light\(s\) dropped: at most 8/);
  });
});
