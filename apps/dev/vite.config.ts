import { defineConfig } from "vite";

export default defineConfig({
  // Top-level await in main.ts (awaiting the GPU device) needs ES2022 output.
  build: { target: "es2022" },
});
