// A second canvas for what is fixed to the screen (roadmap 29.2). The page's
// canvas scrolls with the page, so between two frames of a scroll everything
// drawn into it moves, a fixed header's shadow too: it slid off the header
// and jumped back. Here fixed elements are taken out of the page's canvas and
// drawn into one that is itself position: fixed.
//
// The lights fill each other's shadows, so a fixed element's shadow can't be
// drawn alone on top. The layer holds what turns the page's canvas into the
// whole picture: the whole is drawn for the layer's part of the screen, the
// page's canvas is copied from there, and fixed.wgsl works out the difference.
//
// Loaded with a page's first fixed element. It stands in for the shadow pass
// (same interface), so the renderer doesn't know which it has.
import { zoomOf } from "./anchor.ts";
import { beamPoint } from "./beam.ts";
import { type Box, influenceBox, type LightReach } from "./influence.ts";
import { type Light, shadowStep, skyShift } from "./light.ts";
import { areaShape, areaSize, edgeBar, tubeShape } from "./long-lights.ts";
import { EMISSIVE } from "./material.ts";
import type { Overlay } from "./overlay.ts";
import source from "./shaders/fixed.wgsl?raw";
import { lightPoint } from "./shadow.ts";
import type { createShadowPass, ShadowPass } from "./shadow-pass.ts";
import type { Slab } from "./slab.ts";
import { createTopLayer } from "./top-layer.ts";

/** The layer's place is rounded to this many px, so that it rarely changes size. */
const GRID = 64;
/** Over this share of the screen the layer costs more than it is worth. */
const MOST = 0.5;
/** The material of what only covers lit elements (NOTHING in covers.ts). */
const COVER = 15;
/** A glossy page mirrors an element this far below it, per px of height (reflect.wgsl). */
const MIRRORED = 1.5;

type Setter = [name: keyof ShadowPass, ...args: unknown[]];
type Pointer = { x: number; y: number } | null;
type View = { x: number; y: number; width: number; height: number };

/** A light as influenceBox takes it, for the element at (cx, cy), in document px. */
function reachOf(
  l: Light,
  cx: number,
  cy: number,
  pointer: Pointer,
  view: View,
): LightReach | null {
  if (l.type === "directional") {
    const [stepX, stepY] = shadowStep(l);
    return { kind: "directional", stepX, stepY, softness: l.softness };
  }
  if (l.type === "ambient")
    return { kind: "directional", stepX: 0, stepY: skyShift(l), softness: l.spread };
  let at: readonly [number, number];
  let size = l.size;
  if (l.type === "cursor") {
    if (!pointer) return null;
    at = [pointer.x + view.x, pointer.y + view.y];
  } else if (l.type === "overhead" || l.type === "edge") {
    const bar = edgeBar(l.type === "edge" ? l.side : "top", l.offset, view);
    if (!bar) return null;
    const [x, y] = lightPoint({ ...bar, halfWidth: 0 }, [cx - view.x, cy - view.y]);
    at = [x + view.x, y + view.y];
  } else if (l.type === "area" || l.type === "tube") {
    at = lightPoint(l.type === "area" ? areaShape(l) : tubeShape(l), [cx, cy]);
    if (l.type === "area") size = areaSize(l);
  } else at = l.type === "beam" ? beamPoint(l, cx, cy) : [l.x, l.y];
  return { kind: "point", lx: at[0], ly: at[1], height: Math.max(l.height, 1), size };
}

/** The box of a list (clip.ts), level with the page: it does nothing itself. */
const isFrame = (s: Slab) => s.opacity === 0 && s.z === 0 && s.material === undefined;

/**
 * The part of the screen (viewport px) that the fixed elements and what they
 * do to the page below take up, rounded out to GRID. Null if there is none.
 */
export function fixedRegion(
  fixed: readonly Slab[],
  lights: readonly Light[],
  pointer: Pointer,
  view: View,
): Box | null {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const s of fixed) {
    if (isFrame(s)) continue;
    // As if where it is on the page now.
    const cx = s.x + s.width / 2 + view.x;
    const cy = s.y + s.height / 2 + view.y;
    const b = influenceBox(
      { cx, cy, halfW: s.width / 2, halfH: s.height / 2, z: s.z },
      // (What only covers has no shadow, but it is taken out of the page's canvas.)
      s.material === COVER ? [] : lights.flatMap((l) => reachOf(l, cx, cy, pointer, view) ?? []),
    );
    x0 = Math.min(x0, b.minX - view.x);
    y0 = Math.min(y0, b.minY - view.y);
    x1 = Math.max(x1, b.maxX - view.x);
    y1 = Math.max(y1, Math.max(b.maxY, cy + s.height / 2 + MIRRORED * s.z) - view.y);
  }
  const out = (v: number, most: number, round: (v: number) => number) =>
    Math.min(Math.max(round(v / GRID) * GRID, 0), most);
  const box = {
    minX: out(x0, view.width, Math.floor),
    minY: out(y0, view.height, Math.floor),
    maxX: out(x1, view.width, Math.ceil),
    maxY: out(y1, view.height, Math.ceil),
  };
  return box.maxX > box.minX && box.maxY > box.minY ? box : null;
}

/**
 * The shadow pass with a layer for fixed elements. `said` is what `main` has
 * been told so far, for the second pass; `onChange` asks for a frame.
 */
export function addFixedLayer(
  overlay: Overlay,
  main: ShadowPass,
  said: Iterable<Setter>,
  onChange: () => void,
  // Handed over, not imported: the bundler would split the renderer in two.
  createPass: typeof createShadowPass,
): ShadowPass {
  const { device, format } = overlay;
  // The page's canvas is read back from: it must allow a copy. Configuring a
  // canvas blanks it, so only within a frame that then draws it: done when
  // this code arrived, the page went unlit until its next frame.
  let copyable = false;
  const allowCopy = () => {
    if (copyable) return;
    copyable = true;
    overlay.context.configure({
      device,
      format,
      alphaMode: "premultiplied",
      usage:
        GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC | GPUTextureUsage.COPY_DST,
    });
  };
  // Not when the app has placed the lighting under its own chrome (zIndex).
  const top = overlay.canvas.style.zIndex === "2147483647" ? createTopLayer() : null;
  const whole = createPass(device, format, "medium", onChange);
  let slabs: readonly Slab[] = [];
  let lights: readonly Light[] = [];
  let pointer: Pointer = null;
  let bounce = false;
  let night = 0;
  // The page's colour (fixed.wgsl).
  const ground = device.createBuffer({
    label: "penumbra ground",
    size: 16,
    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
  });
  const setGround = (rgb: readonly number[]) =>
    device.queue.writeBuffer(ground, 0, new Float32Array([...rgb, 1]));
  setGround([1, 1, 1]);
  const tell = (name: keyof ShadowPass, args: unknown[]) => {
    if (name === "setSlabs") {
      slabs = args[0] as readonly Slab[];
      if (top) slabs = top.read(slabs);
      args = [slabs];
    }
    if (name === "setLights") [lights, pointer] = args as [readonly Light[], Pointer];
    if (name === "setNight") night = args[0] as number;
    if (name === "setPageColor") setGround(args[0] as number[]);
    if (name === "setBounce") bounce = args[0] !== null;
    // Its resolution follows the page's (below).
    else if (name !== "setQuality") (whole[name] as (...a: unknown[]) => unknown)(...args);
  };
  for (const [name, ...args] of said) tell(name, args);

  const canvas = document.createElement("canvas");
  canvas.dataset.penumbraFixed = "";
  canvas.setAttribute("aria-hidden", "true");
  Object.assign(canvas.style, {
    all: "initial", // (as the page's canvas: overlay.ts)
    position: "fixed",
    pointerEvents: "none",
    display: "none",
    zIndex: overlay.canvas.style.zIndex,
  });
  // Over the page's canvas: it corrects what is already there (both have the
  // highest z-index, so their order in the document decides).
  const page = overlay.canvas;
  (page.closest("[data-penumbra-overlay-anchor]") ?? page).after(canvas);
  const context = canvas.getContext("webgpu");
  context?.configure({ device, format, alphaMode: "premultiplied" });

  const module = device.createShaderModule({ label: "penumbra fixed", code: source });
  const pipeline = (vertex: string, fragment: string, blend?: GPUBlendState) =>
    device.createRenderPipelineAsync({
      label: `penumbra ${fragment}`,
      layout: "auto",
      vertex: { module, entryPoint: vertex },
      fragment: { module, entryPoint: fragment, targets: [{ format, ...(blend && { blend }) }] },
    });
  const fade: GPUBlendComponent = { srcFactor: "zero", dstFactor: "one-minus-src-alpha" };
  let pipelines: GPURenderPipeline[] | null = null;
  let destroyed = false;
  const ready = Promise.all([
    pipeline("vs_hole", "fs_hole", { color: fade, alpha: fade }),
    pipeline("vs_all", "fs_layer"),
  ]).then(
    ([hole, layer]) => {
      if (destroyed) return;
      pipelines = [hole, layer];
      split();
      onChange();
    },
    (error: unknown) => console.warn("penumbra: the fixed layer failed to compile", error),
  );

  // The second pass's shaders, once there is something for it to draw: a page
  // whose header isn't lit doesn't wait for them.
  let second: Promise<void> | undefined;
  let secondReady = false;
  const askSecond = () => {
    second ??= whole.settled().then(() => {
      secondReady = true;
      if (destroyed) return;
      split();
      onChange();
    });
  };

  // What goes over lit dialogs and popovers (top-layer.ts): this layer alone
  // if it is in use, else the page's whole canvas, unless the backdrop blurs
  // the page.
  const anchor = page.closest<HTMLElement>("[data-penumbra-overlay-anchor]");

  let fixed: Slab[] = [];
  // Whether the page's canvas is without the fixed elements now.
  let on = false;
  // All that is fixed only covers what is lit, as a header without a height, and
  // the light is that of the sky and suns: then there is nothing to draw for it
  // but its hole, and the layer isn't used.
  let holesOnly = false;
  const isCover = (s: Slab) =>
    s.material === COVER && s.opacity === 0 && s.mask === undefined && !s.rotation && !s.lean;
  const isFlat = (l: Light) => l.type === "ambient" || (l.type === "directional" && !l.pattern);
  // Too much of the screen, last time it was worked out.
  let tooLarge = false;
  // Quality "auto" has begun to switch effects off: the GPU has no time to
  // draw anything twice.
  const struggling = () => main.effectsOff.length > 0;
  /** Gives each pass its slabs. Returns how many the page's took up. */
  const split = (): number => {
    fixed = slabs.filter((s) => s.fixed);
    holesOnly = night <= 0 && fixed.every(isCover) && lights.every(isFlat);
    if (fixed.length && !holesOnly) askSecond();
    // Left whole: light that comes from a fixed element (it is on the page
    // too), bounce light and haze (they reach far past any element).
    on =
      !!pipelines &&
      !!context &&
      (holesOnly || (secondReady && !tooLarge && !struggling())) &&
      fixed.length > 0 &&
      !fixed.some((s) => s.light) &&
      !(bounce && slabs.some((s) => s.material === EMISSIVE)) &&
      !lights.some((l) => (l.haze ?? 0) > 0);
    const layered = on && !holesOnly;
    if (!layered) canvas.style.display = "none";
    top?.raise(layered ? canvas : top.filtered ? null : anchor);
    return main.setSlabs(on ? slabs.filter((s) => !s.fixed) : slabs);
  };

  let holes: GPUBuffer | null = null;
  const pass = (
    encoder: GPUCommandEncoder,
    view: GPUTextureView,
    p: GPURenderPipeline,
    entries: GPUBindGroupEntry[],
    loadOp: GPULoadOp,
    instances: number,
    vertices: number,
  ) => {
    const rp = encoder.beginRenderPass({
      colorAttachments: [{ view, loadOp, storeOp: "store" }],
    });
    rp.setPipeline(p);
    rp.setBindGroup(0, device.createBindGroup({ layout: p.getBindGroupLayout(0), entries }));
    rp.draw(vertices, instances);
    rp.end();
  };
  /** Holes in the page's canvas where a fixed element is on top. */
  const cut = (
    ...[encoder, frame, originX, originY, viewport]: Parameters<ShadowPass["encode"]>
  ) => {
    if (!pipelines) return;
    const view = viewport ?? { x: originX, y: originY };
    const k = frame.pxPerCss;
    const data = new Float32Array(fixed.length * 8);
    fixed.forEach((s, i) => {
      if (s.mask !== undefined || s.rotation || isFrame(s)) return; // not a box: no hole
      data.set(
        [
          (s.x + s.width / 2 + view.x - originX) * k,
          (s.y + s.height / 2 + view.y - originY) * k,
          (s.width / 2) * k,
          (s.height / 2) * k,
          Math.min(s.radius, s.width / 2, s.height / 2) * k,
          frame.width,
          frame.height,
        ],
        i * 8,
      );
    });
    if (!holes || holes.size < data.byteLength) {
      holes?.destroy();
      holes = device.createBuffer({
        label: "penumbra holes",
        size: data.byteLength,
        usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
      });
    }
    device.queue.writeBuffer(holes, 0, data);
    const entries = [{ binding: 0, resource: { buffer: holes } }];
    pass(encoder, frame.view, pipelines[0] as GPURenderPipeline, entries, "load", fixed.length, 6);
  };

  // The page's picture without its holes, kept while only they move: as the
  // page scrolls inside its canvas, the header stays where it is on the screen.
  // It is copied then, and not shaded again.
  let kept: GPUTexture | null = null;
  let shaded = true;
  const drawWithHoles = (
    ...[encoder, frame, originX, originY, viewport, partial, same]: Parameters<ShadowPass["encode"]>
  ) => {
    const { width, height, clearValue, pxPerCss } = frame;
    const page = overlay.context.getCurrentTexture();
    let partly = false;
    shaded = !same || kept?.width !== width || kept.height !== height || main.followsView;
    if (shaded) {
      if (kept?.width !== width || kept.height !== height) {
        kept?.destroy();
        kept = device.createTexture({
          label: "penumbra page",
          size: [width, height],
          format,
          usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC,
        });
      }
      const inner = {
        ...{ width, height, clearValue, pxPerCss, originX, originY },
        view: kept.createView(),
      };
      partly = main.encode(encoder, inner, originX, originY, viewport, partial);
    }
    encoder.copyTextureToTexture({ texture: kept as GPUTexture }, { texture: page }, [
      width,
      height,
    ]);
    cut(encoder, frame, originX, originY, viewport);
    return partly;
  };

  let textures: GPUTexture[] = [];
  let placed = "";
  const draw = (
    ...[encoder, frame, originX, originY, viewport]: Parameters<ShadowPass["encode"]>
  ) => {
    const view = viewport ?? { x: originX, y: originY, width: canvas.width, height: canvas.height };
    const box = fixedRegion(fixed, lights, pointer, view);
    const share = box
      ? ((box.maxX - box.minX) * (box.maxY - box.minY)) / (view.width * view.height)
      : 0;
    if (share > MOST) {
      tooLarge = true;
      split();
      onChange();
    }
    if (!box || share > MOST || !pipelines || !context) {
      canvas.style.display = "none";
      return;
    }
    const k = frame.pxPerCss;
    const page = overlay.context.getCurrentTexture();
    cut(encoder, frame, originX, originY, viewport);
    const layer = pipelines[1] as GPURenderPipeline;

    // The layer's part of the page's canvas, in its pixels.
    const px = Math.round((box.minX + view.x - originX) * k);
    const py = Math.round((box.minY + view.y - originY) * k);
    const width = Math.min(Math.round((box.maxX - box.minX) * k), page.width - px);
    const height = Math.min(Math.round((box.maxY - box.minY) * k), page.height - py);
    if (canvas.width !== width || canvas.height !== height || !textures.length) {
      canvas.width = width;
      canvas.height = height;
      for (const t of textures) t.destroy();
      textures = ["whole", "page"].map((label) =>
        device.createTexture({
          label: `penumbra fixed (${label})`,
          size: [width, height],
          format,
          usage:
            GPUTextureUsage.TEXTURE_BINDING |
            GPUTextureUsage.RENDER_ATTACHMENT |
            GPUTextureUsage.COPY_DST,
        }),
      );
    }
    const [all, below] = textures as [GPUTexture, GPUTexture];
    encoder.copyTextureToTexture({ texture: page, origin: [px, py] }, { texture: below }, [
      width,
      height,
    ]);
    whole.setQuality(main.level);
    const wholeView = all.createView();
    whole.encode(
      encoder,
      {
        ...frame,
        view: wholeView,
        clearValue: { r: 0, g: 0, b: 0, a: 0 },
        width,
        height,
        pxPerCss: k,
      },
      originX + px / k,
      originY + py / k,
      view,
    );
    pass(
      encoder,
      context.getCurrentTexture().createView(),
      layer,
      [
        { binding: 0, resource: wholeView },
        { binding: 1, resource: below.createView() },
        { binding: 2, resource: { buffer: ground } },
      ],
      "clear",
      1,
      3,
    );
    const place = `${box.minX}px ${box.minY}px ${width / k}px ${height / k}px`;
    if (place !== placed || canvas.style.display) {
      placed = place;
      Object.assign(canvas.style, {
        display: "",
        zoom: String(1 / zoomOf(canvas.parentElement)),
        left: `${box.minX}px`,
        top: `${box.minY}px`,
        width: `${width / k}px`,
        height: `${height / k}px`,
      });
    }
  };

  const own: Partial<ShadowPass> = {
    encode(...args) {
      if (on && !holesOnly && struggling()) split();
      if (!on) return main.encode(...args);
      allowCopy();
      if (holesOnly) return drawWithHoles(...args);
      const partly = main.encode(...args);
      draw(...args);
      return partly;
    },
    setSlabs(next) {
      tooLarge = false;
      const was = on;
      const before = JSON.stringify(fixed);
      tell("setSlabs", [next]);
      const uploaded = split();
      // The fixed ones moving is a change too. (A sticky one is read again at
      // each frame of a scroll, and mostly is where it was on the screen.)
      return (on || was) && (on !== was || JSON.stringify(fixed) !== before)
        ? Math.max(uploaded, 1)
        : uploaded;
    },
    async settled() {
      await Promise.all([main.settled(), ready]);
      await second;
    },
    afterSubmit() {
      // (Not shaded: no time to tell quality "auto" of.)
      if (!on || !holesOnly || shaded) main.afterSubmit();
      if (on && !holesOnly) whole.afterSubmit();
    },
    destroy() {
      destroyed = true;
      top?.destroy();
      main.destroy();
      whole.destroy();
      canvas.remove();
      holes?.destroy();
      kept?.destroy();
      ground.destroy();
      for (const t of textures) t.destroy();
    },
  };
  return new Proxy(main, {
    get(pass, name: keyof ShadowPass) {
      if (name === "followsView") return on || pass.followsView;
      const mine = own[name];
      if (mine) return mine;
      const value = pass[name];
      if (typeof value !== "function") return value;
      return (...args: unknown[]) => {
        tell(name, args);
        const result = (value as (...a: unknown[]) => unknown)(...args);
        // A light or the glow may decide whether the layer can be used.
        if (/^set(Lights|Bounce|Night)$/.test(name)) split();
        return result;
      };
    },
  });
}
