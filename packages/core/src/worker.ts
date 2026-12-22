/// <reference lib="webworker" />
/**
 * The rendering worker (opt-in: `createScene({ worker: true })`). It owns
 * the GPU device and the shadow pass, and draws into the overlay canvas,
 * transferred here as an OffscreenCanvas. The main thread sends it slabs,
 * lights and the view; see worker-protocol.ts and worker-renderer.ts.
 */
import { requestDevice } from "./gpu-device.ts";
import { createShadowPass, type ShadowPass } from "./shadow-pass.ts";
import type { FromWorker, ToWorker, WorkerView } from "./worker-protocol.ts";

const post = (message: FromWorker) => postMessage(message);

let canvas: OffscreenCanvas | null = null;
let device: GPUDevice | null = null;
let context: GPUCanvasContext | null = null;
let shadows: ShadowPass | null = null;
let clearColor: GPUColorDict = { r: 0, g: 0, b: 0, a: 0 };
let slabCount = 0;
let frames = 0;
let skippedFrames = 0;
// As in gpu-renderer.ts: redraw only if the scene or the view changed.
let dirty = true;
let view: WorkerView | null = null;
let shown: WorkerView | null = null;

const sameView = (a: WorkerView, b: WorkerView | null) =>
  !!b &&
  a.width === b.width &&
  a.height === b.height &&
  a.pxPerCss === b.pxPerCss &&
  a.scrollX === b.scrollX &&
  a.scrollY === b.scrollY;

function draw() {
  if (!canvas || !device || !context || !shadows || !view) return;
  if (!dirty && sameView(view, shown)) {
    skippedFrames++;
    return;
  }
  if (canvas.width !== view.width || canvas.height !== view.height) {
    canvas.width = view.width;
    canvas.height = view.height;
  }
  dirty = false;
  shown = view;
  const encoder = device.createCommandEncoder({ label: "penumbra frame (worker)" });
  const ctx = context;
  let texture: GPUTextureView | null = null;
  shadows.encode(
    encoder,
    {
      get view() {
        texture ??= ctx.getCurrentTexture().createView();
        return texture;
      },
      clearValue: clearColor,
      width: view.width,
      height: view.height,
      pxPerCss: view.pxPerCss,
      // The worker's canvas stays fixed over the viewport.
      originX: view.scrollX,
      originY: view.scrollY,
    },
    view.scrollX,
    view.scrollY,
  );
  device.queue.submit([encoder.finish()]);
  shadows.afterSubmit();
  frames++;
  post({
    type: "stats",
    frames,
    skippedFrames,
    lightingSize: shadows.lightingSize,
    level: shadows.level,
    effectsOff: shadows.effectsOff,
    drawInterval: shadows.drawInterval,
    gpu: shadows.gpuTimings,
  });
}

async function init(message: Extract<ToWorker, { type: "init" }>) {
  canvas = message.canvas;
  clearColor = message.clearColor;
  device = await requestDevice();
  context = device ? canvas.getContext("webgpu") : null;
  if (!device || !context) {
    post({ type: "failed", reason: device ? "no webgpu context" : "no GPU device" });
    return;
  }
  const format = navigator.gpu.getPreferredCanvasFormat();
  context.configure({ device, format, alphaMode: "premultiplied" });
  // onChange: the bounce chunk arrived (it loads in this worker); redraw.
  shadows = createShadowPass(device, format, message.quality, () => {
    dirty = true;
    draw();
  });
  // On "destroy" the device is released and set to null first; any other
  // loss is unexpected: the main thread falls back to CSS.
  device.lost.then((info) => {
    if (!device) return;
    console.warn(`[penumbra] GPU device lost: ${info.message}`);
    post({ type: "lost" });
  });
  post({ type: "ready", format, maxTextureDimension: device.limits.maxTextureDimension2D });
}

// Messages can arrive while init awaits the device: handle them in order.
let queue: Promise<void> = Promise.resolve();
addEventListener("message", (event: MessageEvent<ToWorker>) => {
  const message = event.data;
  queue = queue.then(async () => {
    switch (message.type) {
      case "init":
        await init(message);
        return;
      case "frame":
        for (const mask of message.masks ?? []) {
          shadows?.setMask(mask);
          dirty = true;
        }
        if (message.pageColor) shadows?.setPageColor(message.pageColor);
        if (message.slabs && shadows) {
          const uploaded = shadows.setSlabs(message.slabs);
          if (uploaded > 0 || message.slabs.length !== slabCount) dirty = true;
          slabCount = message.slabs.length;
        }
        view = message.view;
        draw();
        return;
      case "lights":
        shadows?.setLights(message.lights, message.pointer);
        dirty = true;
        return;
      case "quality":
        shadows?.setQuality(message.quality);
        dirty = true;
        return;
      case "bounce":
        shadows?.setBounce(message.bounce);
        dirty = true;
        return;
      case "night":
        shadows?.setNight(message.night);
        dirty = true;
        return;
      case "grounded":
        shadows?.setGrounded(message.grounded);
        dirty = true;
        return;
      case "floor":
        shadows?.setFloor(message.floor);
        dirty = true;
        return;
      case "settle":
        // Not awaited here: frames and lights keep coming meanwhile.
        void (shadows?.settled() ?? Promise.resolve()).then(() => post({ type: "settled" }));
        return;
      case "destroy":
        shadows?.destroy();
        device?.destroy();
        shadows = null;
        device = null;
        close();
        return;
    }
  });
});
