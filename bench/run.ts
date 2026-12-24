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
 *   --effects=0,1,2         1: cards cycle through the Phase 3–4 materials;
 *                           2: and the Phase 12–13 effects (backlights,
 *                           letter shadows, a screen as a light, gloss)
 *   --new=gloss,screen      with --effects=2, only these of the four
 *   --shape=holes,bevel     badges cut into their cards, cards with round edges;
 *                           also `leather`, a grain on every card
 *   --backlights=1          with --new=backlight, at most this many backlit
 *                           badges (default all 7)
 *                           (glass caustics, chrome bloom, …) under
 *                           viewport-fixed lamps and bars (default 0)
 *   --capacity              instead of the matrix: find the most lit elements
 *                           that hold 60 fps (≥ 57 fps scrolling, no dropped
 *                           frames, GPU p50 ≤ 16.7 ms), and the most whose engine CPU
 *                           p50 stays in the 1 ms main-thread budget, at the
 *                           first --quality (and --effects) given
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
import { searchCapacity } from "./src/report.ts";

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
const effectsList = list("effects", "0").map(Number);
const capacity = args.has("capacity");
// With --effects=2: which Phase 12–13 effects (default all four).
const latest = args.get("new");
// With --new=backlight: at most this many backlit badges (default all 7).
const backlights = args.get("backlights");
const shape = args.get("shape");
const workers = args.has("worker") ? [false, true] : [false];
const duration = Number(args.get("duration") || 5);
const software = args.has("software");
const headless = software || args.has("headless");

// Same flags as the e2e suite (see apps/dev/playwright.config.ts).
const SOFTWARE_FLAGS = [
  "--enable-unsafe-webgpu",
  "--enable-features=Vulkan",
  `--use-angle=${process.env.PW_ANGLE || "vulkan"}`,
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
/**
 * Reading the page after one card turned, 500 elements at most. Its layout is
 * in there, which the browser owes the page anyway, the code is cold, and
 * software rendering keeps every core busy: the least of the three or four
 * turns there is time for is 1 to 3 ms on a desktop and up to 11 on CI. So
 * this catches what goes over the page again and again, not a slow millisecond.
 */
const BUDGET_TURN_READ_MS = 20;

interface BenchResult {
  env: Record<string, unknown>;
  idle: { engineFrames: number };
  ticker: { ticks: number; drawn: number; skipped: number };
  turn: {
    frames: number;
    cpuMs: { p50: number };
    layoutReadMs: { p50: number };
    leastReadMs: number;
  };
  scroll: {
    frames: number;
    fps: number;
    dropped: number;
    frameMs: { p50: number; p95: number };
    engineCpuMs: { avg: number; p50: number; p95: number };
    layoutReadMs: { avg: number };
    gpuMs: {
      total: { p50: number };
      bin: { p50: number };
      shade: { p50: number };
      bounce: { p50: number } | null;
      haze: { p50: number } | null;
      composite: { p50: number } | null;
    } | null;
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

  /** One bench page run; prints a summary line and checks the budgets. */
  const runCase = async (
    n: number,
    quality: string,
    emissive: number,
    haze: number,
    effects: number,
    worker: boolean,
  ) => {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(
      `${base}?n=${n}&quality=${quality}&emissive=${emissive}&haze=${haze}&effects=${effects}&duration=${duration}&auto${worker ? "&worker" : ""}${latest ? `&new=${latest}` : ""}${backlights ? `&backlights=${backlights}` : ""}${shape ? `&shape=${shape}` : ""}`,
    );
    const label = `n=${n} ${quality}${emissive ? ` glow ${emissive}` : ""}${haze ? ` haze ${haze}` : ""}${effects ? ` effects${effects > 1 ? "+new" : ""}` : ""}${worker ? " worker" : ""}`;
    process.stdout.write(`  ${label.padEnd(28)} `);
    try {
      await page.waitForSelector("body[data-bench-done]", {
        state: "attached",
        // The effects scenes draw a frame a second or slower in software.
        timeout: (duration + 45 + n / 100 + (effects ? 60 : 0)) * 1000,
      });
    } catch {
      const status = await page.textContent("#status");
      throw new Error(`${label}: did not finish (${status}) ${errors.join("; ")}`);
    }
    const r = (await page.evaluate("window.__bench")) as BenchResult;
    results.push(r);
    const s = r.scroll;
    const pass = (name: string, v: { p50: number } | null | undefined) =>
      v ? ` ${name} ${v.p50}` : "";
    console.log(
      `${String(s.fps).padStart(5)} fps  dropped ${String(s.dropped).padStart(3)}/${s.frames}  ` +
        `engine cpu p50 ${s.engineCpuMs.p50} ms (layout ${s.layoutReadMs.avg})  ` +
        `gpu p50 ${s.gpuMs?.total.p50 ?? "n/a"} ms` +
        (s.gpuMs
          ? ` (${[pass("bin", s.gpuMs.bin), pass("bounce", s.gpuMs.bounce), pass("haze", s.gpuMs.haze), pass("shade", s.gpuMs.shade), pass("composite", s.gpuMs.composite)].join("").trim()})`
          : "") +
        `  idle frames ${r.idle.engineFrames}  ` +
        `ticker drawn ${r.ticker.drawn}/${r.ticker.ticks}  ` +
        `turn read p50 ${r.turn.layoutReadMs.p50} ms (${r.turn.frames})`,
    );
    if (software) {
      if (r.idle.engineFrames !== 0)
        failures.push(`${label}: ${r.idle.engineFrames} engine frames while idle`);
      if (r.ticker.drawn !== 0)
        failures.push(
          `${label}: ${r.ticker.drawn} frames drawn for DOM changes that moved nothing lit`,
        );
      if (r.turn.leastReadMs > BUDGET_TURN_READ_MS)
        failures.push(
          `${label}: reading the page took at least ${r.turn.leastReadMs} ms after one card turned, > ${BUDGET_TURN_READ_MS} ms`,
        );
      if (s.engineCpuMs.p50 > BUDGET_ENGINE_CPU_P50_MS)
        failures.push(
          `${label}: engine CPU p50 ${s.engineCpuMs.p50} ms > ${BUDGET_ENGINE_CPU_P50_MS} ms`,
        );
    }
    await page.close();
    return r;
  };

  let capacityResult: Record<string, unknown> | null = null;
  try {
    if (capacity) {
      const quality = qualities[0] ?? "medium";
      const effects = effectsList[0] ?? 0;
      const holds60 = (r: BenchResult) =>
        r.scroll.fps >= 57 &&
        r.scroll.dropped === 0 &&
        (r.scroll.gpuMs?.total.p50 ?? 0) <= 1000 / 60;
      const inCpuBudget = (r: BenchResult) => r.scroll.engineCpuMs.p50 <= BUDGET_ENGINE_CPU_P50_MS;
      // Most elements for which a test holds (see searchCapacity).
      const MAX = 4000;
      const search = (name: string, test: (r: BenchResult) => boolean) => {
        console.log(`Capacity: ${name}`);
        return searchCapacity(
          async (n) => test(await runCase(n, quality, 0, 0, effects, false)),
          50,
          MAX,
        );
      };
      const fps60 = await search("most lit elements at 60 fps", holds60);
      const cpu = await search("most lit elements in the 1 ms main-thread budget", inCpuBudget);
      capacityResult = { quality, effects: !!effects, software, fps60, cpu1ms: cpu, upTo: MAX };
      console.log(
        `\nMost lit elements (${quality}${effects ? ", effects" : ""}): at 60 fps ${fps60.max}${fps60.bounded ? "" : `+ (stopped at ${MAX})`}; ` +
          `in the 1 ms main-thread budget ${cpu.max}${cpu.bounded ? "" : `+ (stopped at ${MAX})`}` +
          (software ? " (software GPU: the 60 fps figure says nothing about real hardware)" : ""),
      );
      // The budget checks are for the matrix; a capacity search fails cases on purpose.
      failures.length = 0;
    } else {
      for (const n of counts)
        for (const quality of qualities)
          for (const emissive of emissives)
            for (const haze of hazes)
              for (const effects of effectsList)
                for (const worker of workers)
                  await runCase(n, quality, emissive, haze, effects, worker);
    }
  } finally {
    await browser.close();
    stopServer();
  }

  const outDir = join(here, "results");
  mkdirSync(outDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const file = join(
    outDir,
    `${stamp}-${software ? "software" : "hardware"}${capacity ? "-capacity" : ""}.json`,
  );
  const out = capacityResult ? { capacity: capacityResult, runs: results } : results;
  writeFileSync(file, `${JSON.stringify(out, null, 2)}\n`);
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
