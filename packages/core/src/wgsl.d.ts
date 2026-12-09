// Vite's `?raw` suffix imports a file's text as a string (used for .wgsl shaders).
declare module "*.wgsl?raw" {
  const source: string;
  export default source;
}
