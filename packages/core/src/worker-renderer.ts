import { zoomOf } from "./anchor.ts";
import { createDomSync, type DomSync } from "./dom-sync.ts";
import { createOverlayCanvas, observeCanvasSize } from "./overlay.ts";
import type { Quality } from "./quality.ts";
import type { FrameStats, Renderer, SceneStats } from "./renderer.ts";
import type { Slab } from "./slab.ts";
import { createTopLayer } from "./top-layer.ts";
import type { FromWorker, ToWorker, WorkerView } from "./worker-protocol.ts";

export interface WorkerRendererOptions {
  root: Element;
  slabs?: readonly Slab[];
  quality: Quality;
  parent?: HTMLElement;
  maxDpr?: number;
  clearColor?: GPUColorDict;
  onFrameStats?: (stats: FrameStats) => void;
}

/**
 * The WebGPU renderer with its GPU work in a worker (see worker.ts). The
 * main thread keeps what needs the DOM: layout reads (dom-sync), the
 * canvas element's size, scroll. Each animation frame it posts the slabs
 * that changed and the view; the worker encodes and submits.
 *
 * Resolves to null where it can't run (no OffscreenCanvas, no WebGPU in
 * workers, or a CSP that forbids blob workers); the scene then tries the
 * main-thread renderer.
 */
export async function createWorkerRenderer(
  options: WorkerRendererOptions,
): Promise<Renderer | null> {
  if (
    typeof Worker === "undefined" ||
    !("transferControlToOffscreen" in HTMLCanvasElement.prototype)
  )
    return null;

  let worker: Worker;
  try {
    const { startWorker } = await import("./worker-inline.ts");
    worker = startWorker();
  } catch {
    // A strict Content-Security-Policy (no `worker-src blob:`) makes the
    // Worker constructor throw: render on the main thread instead.
    return null;
  }
  const send = (message: ToWorker, transfer: Transferable[] = []) =>
    worker.postMessage(message, transfer);

  const canvas = createOverlayCanvas();
  (options.parent ?? document.body).append(canvas);
  canvas.style.zoom = String(1 / zoomOf(canvas.parentElement));
  const offscreen = canvas.transferControlToOffscreen();
  send(
    {
      type: "init",
      canvas: offscreen,
      quality: options.quality,
      clearColor: options.clearColor ?? { r: 0, g: 0, b: 0, a: 0 },
    },
    [offscreen],
  );

  const ready = await new Promise<Extract<FromWorker, { type: "ready" }> | null>((resolve) => {
    worker.addEventListener("error", () => resolve(null), { once: true });
    worker.addEventListener("message", function first(event: MessageEvent<FromWorker>) {
      if (event.data.type === "ready") resolve(event.data);
      else if (event.data.type === "failed") resolve(null);
      else return;
      worker.removeEventListener("message", first);
    });
  });
  if (!ready) {
    worker.terminate();
    canvas.remove();
    return null;
  }

  let quality = options.quality;
  // The worker draws whenever the main thread sends a frame. When quality
  // "auto" is at its floor and still over budget, it reports a draw
  // interval N, and this thread posts only every Nth animation frame while
  // something changed (roadmap 7.5), as the main-thread renderer draws.
  let stats: Omit<SceneStats, "quality" | "slabs" | "lastFrame"> = {
    frames: 0,
    skippedFrames: 0,
    lightingSize: [0, 0],
    level: options.quality === "auto" ? "medium" : options.quality,
    effectsOff: [],
    drawInterval: 1,
    gpu: null,
  };
  let destroyed = false;
  // Who waits for the worker's shaders, in the order they asked.
  const settling: (() => void)[] = [];
  const compiled = () =>
    new Promise<void>((resolve) => {
      if (destroyed) return resolve();
      settling.push(resolve);
      send({ type: "settle" });
    });
  // The page's elements come on (data-light-start) once there is light to see.
  let seen = false;
  let onLost: (lost: boolean) => void = () => {};
  const lost = new Promise<boolean>((resolve) => (onLost = resolve));
  worker.addEventListener("message", (event: MessageEvent<FromWorker>) => {
    if (event.data.type === "stats") stats = event.data;
    else if (event.data.type === "lost") {
      for (const done of settling.splice(0)) done();
      onLost(!destroyed);
    } else if (event.data.type === "settled") settling.shift()?.();
  });

  let requested = false;
  let size = { width: 0, height: 0, pxPerCss: 1 };
  let slabCount = options.slabs?.length ?? 0;
  let pendingSlabs: readonly Slab[] | null = options.slabs ?? null;
  let lastFrame: FrameStats | null = null;
  let posted = 0;
  let readOnce = () => {};
  const firstFrame = new Promise<void>((resolve) => {
    readOnce = resolve;
  });
  let sincePost = 0;

  const sync: DomSync | null = options.slabs
    ? null
    : createDomSync(options.root, () => invalidate(), true);

  // Over lit dialogs and popovers (not out of a parent of the app's own).
  const top = sync && !options.parent ? createTopLayer() : null;

  // One frame: read layout (the only DOM work), post, done. Whether
  // anything is drawn is up to the worker (it skips unchanged frames).
  const frame = () => {
    requested = false;
    if (destroyed || size.width === 0) return;
    // Paced: skip this frame (layout read included: it stays pending in the
    // DOM sync) and try again next one.
    if (++sincePost < stats.drawInterval) {
      invalidate();
      return;
    }
    sincePost = 0;
    const start = performance.now();
    let slabs = sync ? sync.read(seen) : pendingSlabs;
    pendingSlabs = null;
    const readMs = performance.now() - start;
    if (slabs && top) {
      slabs = top.read(slabs);
      top.raise(top.filtered ? null : canvas);
    }
    if (slabs) slabCount = slabs.length;
    if (sync?.animating) invalidate();
    const view: WorkerView = { ...size, scrollX: window.scrollX, scrollY: window.scrollY };
    // Shapes rasterised on this thread go over as bitmaps (2D canvases
    // can't be transferred; their bitmaps can, without a copy).
    const masks = (sync?.takeMasks() ?? []).map((m) => ({
      slot: m.slot,
      levels: m.levels.map((l) => (l instanceof OffscreenCanvas ? l.transferToImageBitmap() : l)),
    }));
    const message: Extract<ToWorker, { type: "frame" }> = { type: "frame", slabs, view };
    if (slabs && sync) message.pageColor = sync.pageColor;
    if (masks.length) message.masks = masks;
    send(
      message,
      masks.flatMap((m) => m.levels as ImageBitmap[]),
    );
    posted++;
    readOnce();
    lastFrame = {
      frame: posted,
      cpuMs: performance.now() - start,
      readMs,
      uploaded: slabs?.length ?? 0,
      drawn: true, // posted; the worker may still skip it
    };
    options.onFrameStats?.(lastFrame);
  };
  const invalidate = () => {
    if (destroyed || requested) return;
    requested = true;
    requestAnimationFrame(frame);
  };

  const stopObserving = observeCanvasSize(
    canvas,
    options.maxDpr ?? 2,
    ready.maxTextureDimension,
    (width, height, pxPerCss) => {
      size = { width, height, pxPerCss };
      invalidate();
    },
  );
  // Captured on the document, so scroll boxes inside the page are seen
  // too (scroll events don't bubble); the page's own scroll targets the
  // document itself.
  const onScroll = (event: Event) => {
    sync?.scrolled(event.target !== document);
    invalidate();
  };
  document.addEventListener("scroll", onScroll, { capture: true, passive: true });

  return {
    surface: canvas,
    lost,
    async settled(afterRead = true) {
      // As on the main thread: what the elements need is known after a frame.
      if (afterRead) {
        await firstFrame;
        for (let code: unknown; sync?.loaded !== code; ) {
          code = sync?.loaded;
          await code;
          frame(); // read again, with the elements' lights
        }
      }
      await compiled();
      seen = true;
      invalidate();
    },
    setLights(lights, pointer) {
      send({ type: "lights", lights, pointer });
      invalidate();
    },
    setQuality(next) {
      quality = next;
      send({ type: "quality", quality: next });
      invalidate();
    },
    setBounce(bounce) {
      send({ type: "bounce", bounce });
      invalidate();
    },
    setNight(night) {
      send({ type: "night", night });
      invalidate();
    },
    setGrounded(grounded) {
      send({ type: "grounded", grounded });
      invalidate();
    },
    setFloor(floor) {
      send({ type: "floor", floor });
      invalidate();
    },
    setSlabs(slabs) {
      pendingSlabs = slabs;
      invalidate();
    },
    stats() {
      return { ...stats, slabs: slabCount, quality, lastFrame };
    },
    refresh() {
      sync?.refresh();
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      document.removeEventListener("scroll", onScroll, { capture: true });
      stopObserving();
      top?.destroy();
      sync?.destroy();
      send({ type: "destroy" });
      for (const done of settling.splice(0)) done();
      canvas.remove();
    },
  };
}
