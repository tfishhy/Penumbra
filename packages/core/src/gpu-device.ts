/**
 * A GPU device (with timestamp queries where available), or null without
 * WebGPU. Never throws. Works in workers too. Apart from the overlay so that
 * the scene can ask for one while the code that uses it is still loading.
 */
export async function requestDevice(): Promise<GPUDevice | null> {
  if (typeof navigator === "undefined" || !("gpu" in navigator)) return null;
  try {
    const adapter = await navigator.gpu.requestAdapter();
    if (!adapter) return null;
    // timestamp-query lets the engine time its own GPU passes (stats and
    // benchmarks). Optional: request it only where the adapter has it.
    const requiredFeatures: GPUFeatureName[] = adapter.features.has("timestamp-query")
      ? ["timestamp-query"]
      : [];
    return await adapter.requestDevice({ label: "penumbra", requiredFeatures });
  } catch {
    return null;
  }
}
