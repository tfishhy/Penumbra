// Vite's `?raw` suffix imports a file's text as a string (used for .wgsl shaders).
declare module "*.wgsl?raw" {
  const source: string;
  export default source;
}

// Vite's `?worker&inline` suffix bundles a worker into the importing module.
declare module "*?worker&inline" {
  const WorkerConstructor: new (options?: { name?: string }) => Worker;
  export default WorkerConstructor;
}
