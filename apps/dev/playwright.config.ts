import { defineConfig, devices } from "@playwright/test";

// PW_PORT lets a second checkout run its own preview next to a running suite.
const PORT = Number(process.env.PW_PORT) || 4173;

export default defineConfig({
  testDir: "e2e",
  // SwiftShader (software WebGPU) is slow; give GPU setup room. Tests that
  // load a page several times and take DPR-2 screenshots run 25–30 s on a
  // slow container, so 60 s leaves headroom without hiding a real hang.
  timeout: 60_000,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: { baseURL: `http://localhost:${PORT}`, trace: "off" },
  webServer: {
    // Test the production build, not the dev server: that is what users ship.
    command: `pnpm vite preview --port ${PORT} --strictPort`,
    port: PORT,
    reuseExistingServer: !process.env.CI,
  },
  projects: [
    {
      name: "chromium-webgpu",
      use: {
        ...devices["Desktop Chrome"],
        launchOptions: {
          // Headless CI machines have no GPU. These flags run both WebGPU
          // and the page compositor on SwiftShader's software Vulkan, so the
          // real pipeline renders real pixels in CI. Both must share the same
          // backend: with `--use-angle=swiftshader` (GL) instead, the device
          // works but WebGPU canvas frames never reach the screenshot.
          args: [
            "--enable-unsafe-webgpu",
            "--enable-features=Vulkan",
            "--use-angle=vulkan",
            "--use-vulkan=swiftshader",
            "--use-webgpu-adapter=swiftshader",
          ],
        },
      },
    },
  ],
});
