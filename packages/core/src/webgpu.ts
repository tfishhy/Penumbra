/**
 * The WebGPU renderer, all of it: the canvas, the layout reader, the passes
 * and their shaders. A chunk of its own, loaded by the scene while the GPU
 * device is requested, so a page on the CSS fallback never downloads it.
 */
export { createGpuRenderer } from "./gpu-renderer.ts";
export { createOverlay } from "./overlay.ts";
