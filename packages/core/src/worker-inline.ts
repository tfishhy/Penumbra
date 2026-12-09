// The rendering worker, inlined: Vite bundles worker.ts into this module
// and starts it from a blob URL. A separate worker *file* would need every
// app's bundler to find and copy it out of node_modules, which they don't
// reliably do for a library; inline always works. This module is imported
// lazily (only with `worker: true`), so the core doesn't grow.
import PenumbraWorker from "./worker.ts?worker&inline";

export function startWorker(): Worker {
  return new PenumbraWorker({ name: "penumbra" });
}
