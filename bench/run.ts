/**
 * Benchmark harness: builds the bench page, serves it, drives it with
 * Playwright over a matrix of element counts × quality presets, writes the
 * results as JSON and prints a summary table.
 *
 *   pnpm --filter @penumbra/bench bench              # real GPU, headed
 *   pnpm --filter @penumbra/bench bench --software   # SwiftShader (CI)
 *
 * Flags:
 *   --n=50,200,500          element counts (default 100,500)
 *   --quality=high,medium   presets (default high,medium,low)
 *   --emissive=0,4          glowing elements, for bounce light (default 0)
 *   --haze=0,0.6            haze on the default light (light shafts; default 0)
 *   --worker                also run every case with GPU work in a worker
 *   --duration=5            seconds of scrolling per run (default 5)
 *   --software              software WebGPU (SwiftShader); enforces the
 *                           budgets that mean something without a GPU
 *   --headless              headless even without --software
 *   --no-build              reuse the existing dist/
 *
 * Software numbers measure the *engine's main-thread cost* and the *idle*
 * behaviour faithfully; GPU times and FPS under SwiftShader say nothing about
 * real hardware (ADR 0003). Run without --software on a real machine for those.
 */
import { type ChildProcess, execFileSync, spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

const here = dirname(fileURLToPath(import.meta.url));
const PORT = 4174;

// ---- arguments ------------------------------------------------------------
const args = new Map<string, string>();
for (const a of process.argv.slice(2)) {
  const [k, v = ""] = a.replace(/^--/, "").split("=");
  if (k) args.set(k, v);
}
const list = (key: string, fallback: string) =>
  (args.get(key) || fallback).split(",").filter(Boolean);
const counts = list("n", "100,500").map(Number);
const qualities = list("quality", "high,medium,low");
const emissives = list("emissive", "0").map(Number);
const hazes = list("haze", "0").map(Number);
const workers = args.has("worker") ? [false, true] : [false];
const duration = Number(args.get("duration") || 5);
const software = args.has("software");
const headless = software || args.has("headless");

// Same flags as the e2e suite (see apps/dev/playwright.config.ts).
const SOFTWARE_FLAGS = [
  "--enable-unsafe-webgpu",
  "--enable-features=Vulkan",
  "--use-angle=vulkan",
  "--use-vulkan=swiftshader",
  "--use-webgpu-adapter=swiftshader",
];
// On real hardware Chrome enables WebGPU by default on macOS/Windows/ChromeOS;
// Linux still needs the flag. Don't throttle background frames either.
const HARDWARE_FLAGS = [
  "--enable-unsafe-webgpu",
  "--enable-features=Vulkan",
  "--disable-background-timer-throttling",
];

// ---- budgets ---------------------------------------------------------------
// Only what software rendering can judge: the engine must do nothing while
// idle, must not redraw for DOM changes that move nothing lit, and its
// per-frame main-thread work must stay small.
const BUDGET_ENGINE_CPU_P50_MS = 1;

interface BenchResult {
  env: Record<string, unknown>;
  idle: { engineFrames: number };
  ticker: { ticks: number; drawn: number; skipped: number };
  scroll: {
    frames: number;
    fps: number;
    dropped: number;
    frameMs: { p50: number; p95: number };
    engineCpuMs: { avg: number; p50: number; p95: number };
    layoutReadMs: { avg: number };
    gpuMs: { total: { p50: number }; bounce: { p50: number } | null } | null;
  };
}

async function waitForServer(url: string, timeoutMs = 15_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      if ((await fetch(url)).ok) return;
    } catch {
      // not up yet
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`preview server did not start at ${url}`);
}

async function main() {
  if (!args.has("no-build")) {
    console.log("Building bench page…");
    execFileSync("pnpm", ["vite", "build", "--logLevel", "warn"], { cwd: here, stdio: "inherit" });
  }

  const server: ChildProcess = spawn(
    "pnpm",
    ["vite", "preview", "--port", String(PORT), "--strictPort"],
    {
      cwd: here,
      stdio: "ignore",
      detached: true, // own process group, so we can stop pnpm *and* vite
    },
  );
  const stopServer = () => {
    if (server.pid) {
      try {
        process.kill(-server.pid);
      } catch {
        // already gone
      }
    }
  };
  process.on("exit", stopServer);

  const base = `http://localhost:${PORT}/`;
  await waitForServer(base);

  const browser = await chromium.launch({
    headless,
    args: software ? SOFTWARE_FLAGS : HARDWARE_FLAGS,
  });
  const results: BenchResult[] = [];
  const failures: string[] = [];
  try {
    for (const n of counts) {
      for (const quality of qualities)
        for (const emissive of emissives)
          for (const haze of hazes)
            for (const worker of workers) {
              const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
              const errors: string[] = [];
              page.on("pageerror", (e) => errors.push(e.message));
              await page.goto(
                `${base}?n=${n}&quality=${quality}&emissive=${emissive}&haze=${haze}&duration=${duration}&auto${worker ? "&worker" : ""}`,
              );
              const label = `n=${n} ${quality}${emissive ? ` glow ${emissive}` : ""}${haze ? ` haze ${haze}` : ""}${worker ? " worker" : ""}`;
              process.stdout.write(`  ${label.padEnd(24)} `);
              try {
                await page.waitForSelector("body[data-bench-done]", {
                  state: "attached",
                  timeout: (duration + 20) * 1000,
                });
              } catch {
                const status = await page.textContent("#status");
                throw new Error(`${label}: did not finish (${status}) ${errors.join("; ")}`);
              }
              const r = (await page.evaluate("window.__bench")) as BenchResult;
              results.push(r);
              const s = r.scroll;
              console.log(
                `${String(s.fps).padStart(5)} fps  dropped ${String(s.dropped).padStart(3)}/${s.frames}  ` +
                  `engine cpu p50 ${s.engineCpuMs.p50} ms (layout ${s.layoutReadMs.avg})  ` +
                  `gpu p50 ${s.gpuMs?.total.p50 ?? "n/a"} ms` +
                  (s.gpuMs?.bounce ? ` (bounce ${s.gpuMs.bounce.p50})` : "") +
                  `  idle frames ${r.idle.engineFrames}  ` +
                  `ticker drawn ${r.ticker.drawn}/${r.ticker.ticks}`,
              );
              if (software) {
                if (r.idle.engineFrames !== 0)
                  failures.push(`${label}: ${r.idle.engineFrames} engine frames while idle`);
                if (r.ticker.drawn !== 0)
                  failures.push(
                    `${label}: ${r.ticker.drawn} frames drawn for DOM changes that moved nothing lit`,
                  );
                if (s.engineCpuMs.p50 > BUDGET_ENGINE_CPU_P50_MS)
                  failures.push(
                    `${label}: engine CPU p50 ${s.engineCpuMs.p50} ms > ${BUDGET_ENGINE_CPU_P50_MS} ms`,
                  );
              }
              await page.close();
            }
    }
  } finally {
    await browser.close();
    stopServer();
  }

  const outDir = join(here, "results");
  mkdirSync(outDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const file = join(outDir, `${stamp}-${software ? "software" : "hardware"}.json`);
  writeFileSync(file, `${JSON.stringify(results, null, 2)}\n`);
  console.log(`\nWrote ${file}`);

  if (failures.length) {
    console.error(`\nBudget failures:\n  ${failures.join("\n  ")}`);
    process.exit(1);
  }
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
