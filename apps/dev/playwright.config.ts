import { defineConfig, devices } from "@playwright/test";

// PW_PORT lets a second checkout run its own preview next to a running suite.
const PORT = Number(process.env.PW_PORT) || 4173;

export default defineConfig({
  testDir: "e2e",
  // Time limits are for hangs, not for speed: software WebGPU (SwiftShader)
  // takes up to a few seconds a frame on a shared CI runner, and tests that
  // load a page several times or take DPR-2 screenshots ran past 60 s there
  // though nothing was wrong (46 failures on one run, almost all of them
  // limits). A passing test never waits for a limit.
  timeout: 180_000,
  expect: { timeout: 30_000 },
  // On CI the suite is split over several runners (ci.yml), one test at a
  // time on each: two at once compete for the CPU that draws the page.
  // fullyParallel only makes the split even, test by test.
  fullyParallel: !!process.env.CI,
  ...(process.env.CI && { workers: 1 }),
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
            // (Some builds of Chromium show a WebGPU canvas only with the page on
            // SwiftShader by name: PW_ANGLE=swiftshader there.)
            `--use-angle=${process.env.PW_ANGLE || "vulkan"}`,
            "--use-vulkan=swiftshader",
            "--use-webgpu-adapter=swiftshader",
            // Coloured edges on letters, which some machines' fonts have and
            // only where nothing is blended over the page: comparing a page
            // with and without its lighting compared those.
            "--disable-lcd-text",
          ],
        },
      },
    },
  ],
});
