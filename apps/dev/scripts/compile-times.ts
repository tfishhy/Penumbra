// How long the shading takes to compile with each effect (roadmap 98.5):
//
//   pnpm --filter @penumbra/dev build && pnpm --filter @penumbra/dev exec vite preview &
//   node apps/dev/scripts/compile-times.ts            # in software, as CI does
//   node apps/dev/scripts/compile-times.ts --gpu      # on this computer's graphics card
//
// It takes the plain page's own pipeline and compiles it again with one effect
// at a time, each a program the browser hasn't seen, so that nothing comes out
// of a cache. Medians of five, slowest first.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "@playwright/test";

const gpu = process.argv.includes("--gpu");
const url = process.env.URL ?? "http://localhost:4173/fixture.html?quality=medium";
const dir = join(import.meta.dirname, "../../../packages/core/src/shaders");
const files: Record<string, string> = {};
for (const f of readdirSync(dir))
  files[f.replace(".wgsl", "")] = readFileSync(join(dir, f), "utf8");
const effects = Object.keys(files)
  .filter((f) => f.endsWith("-stub"))
  .map((f) => f.slice(0, -5));

const browser = await chromium.launch({
  headless: !gpu,
  ...(gpu && { channel: "chrome" }),
  args: gpu
    ? []
    : [
        "--enable-unsafe-webgpu",
        "--enable-features=Vulkan",
        `--use-angle=${process.env.PW_ANGLE || "vulkan"}`,
        "--use-vulkan=swiftshader",
        "--use-webgpu-adapter=swiftshader",
      ],
});
const page = await browser.newPage();
await page.addInitScript(() => {
  const create = GPUDevice.prototype.createRenderPipelineAsync;
  GPUDevice.prototype.createRenderPipelineAsync = function (d) {
    if (d.label === "fs_lowres") Object.assign(window, { shading: d });
    return create.call(this, d);
  };
});
await page.goto(url);
await page.waitForFunction(() => "shading" in window);
const result = await page.evaluate(
  async ({ files, effects }) => {
    const { shading } = window as unknown as { shading: GPURenderPipelineDescriptor };
    const fragment = shading.fragment as GPUFragmentState;
    const adapter = await navigator.gpu.requestAdapter();
    const device = await adapter?.requestDevice();
    if (!adapter || !device) throw new Error("no WebGPU");
    let n = 0;
    const compile = async (on?: string) => {
      const code = `${files.common}${files.shadows}${effects
        .map((e) => files[e === on ? e : `${e}-stub`])
        .join("")}`.replace(/return /, `let unseen = ${++n}.0; _ = unseen; return `);
      const constants = Object.fromEntries(
        Object.keys(fragment.constants ?? {}).map((k) => [k, +(k.toLowerCase() === on)]),
      );
      const t = performance.now();
      const module = device.createShaderModule({ code });
      await device.createRenderPipelineAsync({
        ...shading,
        vertex: { ...shading.vertex, module },
        fragment: { ...fragment, module, constants },
      });
      return performance.now() - t;
    };
    await compile(); // (the first is slower, whatever it is)
    const times = new Map<string, number[]>();
    for (let round = 0; round < 5; round++)
      for (const e of ["plain", ...effects]) {
        const ms = await compile(e === "plain" ? undefined : e);
        times.set(e, [...(times.get(e) ?? []), ms]);
      }
    const { vendor, architecture } = adapter.info;
    return {
      on: `${vendor} ${architecture}`,
      times: [...times].map(([e, ms]) => [e, ms.sort((a, b) => a - b)[2] ?? 0] as const),
    };
  },
  { files, effects },
);
await browser.close();
console.log(result.on);
for (const [effect, ms] of result.times.sort((a, b) => b[1] - a[1]))
  console.log(`${effect.padEnd(10)} ${ms.toFixed(0)} ms`);
