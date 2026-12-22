import {
  createScene,
  type FrameStats,
  type GpuTimings,
  type LightInput,
  type Quality,
  type Scene,
} from "penumbra-light";
import { droppedFrames, estimateRefreshMs, round, type Summary, summarize } from "./report.ts";

/**
 * Benchmark page. Generates `n` lit elements (cards, every third with a
 * badge; `emissive` of the cards glow, spread evenly, for bounce light;
 * `effects=1` cycles the cards through the Phase 3–4 materials, coloured
 * glass (caustics) and chrome (bloom) among them, under a lamp, a spot and
 * a neon tube), then:
 *   1. warm-up: 1 s, then until nothing is drawn, so start-up work doesn't pollute the numbers;
 *   2. idle: 1 s with nothing changing (expect 0 engine frames);
 *   3. ticker: 1 s of a clock element changing its text 10×/s, as dashboards
 *      do. Each tick forces a layout read, but nothing lit moves, so the
 *      engine should draw nothing;
 *   4. scroll: `duration` s of continuous scrolling, one step per frame,
 *      bouncing at the ends, recording every frame; longer on a host so slow
 *      that it draws under MIN_FRAMES in that time (at most MORE_SECONDS
 *      more): the median of three or four frames is luck;
 *   5. turn: one card turns, a step at a time, at most TURNS, as under a
 *      pointer. Everything is measured again then, but what the others are
 *      hasn't changed: what that costs is the engine's to keep small.
 * Results appear as a table and as JSON (also on window.__bench, and
 * body[data-bench-done] is set for the Playwright harness).
 */

const MIN_FRAMES = 12;
const TURNS = 24;
const MORE_SECONDS = 8;

const params = new URLSearchParams(location.search);
const n = Math.max(1, Number(params.get("n") ?? 100));
const quality = (params.get("quality") ?? "auto") as Quality;
const duration = Math.max(1, Number(params.get("duration") ?? 5));
const emissive = Math.max(0, Number(params.get("emissive") ?? 0));
const haze = Math.min(1, Math.max(0, Number(params.get("haze") ?? 0)));
const effects = params.get("effects") === "1" || params.get("effects") === "2";
// effects=2 adds the Phase 12–13 effects (roadmap 13.5): backlit badges,
// letter-shaped headings, a screen lighting the page and a glossy floor.
// Against effects=1 it measures what they cost.
const latest = params.get("effects") === "2";
// Which of them, to cost each alone: new=gloss,backlight,letters,screen.
const maxBacklights = Number(params.get("backlights") ?? Number.POSITIVE_INFINITY);
const latestOn = new Set((params.get("new") ?? "gloss,backlight,letters,screen").split(","));
// shape=holes: the badges are cut into their cards; shape=bevel: every card has a
// round edge; shape=leather: a grain (roadmap 69.4). Several: holes,bevel.
const shape = new Set((params.get("shape") ?? "").split(","));
// The materials the effects scene cycles through, with a background each
// (glass and acrylic tinted, so they cast coloured light and caustics).
const EFFECT_MATERIALS: [string, string][] = [
  ["matte", ""],
  ["gloss", ""],
  ["glass", "rgb(255 80 80 / 0.45)"],
  ["chrome", "#c8ccd4"],
  ["paper", ""],
  ["velvet", "#6b2f4a"],
  ["iridescent", ""],
  ["acrylic", "rgb(80 160 255 / 0.5)"],
  ["translucent", "#e8c98a"],
  ["brushed", "#b8bcc4"],
];
const GLOW_COLORS = ["#ff7a1a", "#00b4ff", "#7c5cff", "#2bd96b"];
const SCROLL_STEP = 6; // px per frame ≈ 360 px/s at 60 Hz

const $ = <T extends Element>(sel: string) => document.querySelector(sel) as T;
const status = $<HTMLParagraphElement>("#status");
const form = $<HTMLFormElement>("#form");

// Reflect parameters in the form; submitting reloads with new parameters.
for (const [k, v] of params) {
  const field = form.elements.namedItem(k);
  if (field instanceof HTMLInputElement || field instanceof HTMLSelectElement) field.value = v;
}
form.addEventListener("submit", (e) => {
  e.preventDefault();
  const next = new URLSearchParams(new FormData(form) as unknown as Record<string, string>);
  next.set("auto", "");
  location.search = next.toString();
});

/** Build exactly n lit elements: cards, with a badge on every third card. */
function buildPage(count: number, glowing: number) {
  const grid = $<HTMLElement>("#grid");
  const depths = [4, 8, 12, 16, 24];
  let made = 0;
  let i = 0;
  while (made < count) {
    const card = document.createElement("article");
    card.className = "card";
    card.dataset.depth = String(depths[i % depths.length]);
    if (shape.has("bevel")) card.dataset.bevel = "12";
    if (shape.has("leather")) card.dataset.texture = "leather";
    const h = document.createElement("h2");
    h.textContent = `Card ${i + 1}`;
    card.append(h);
    made++;
    if (i % 3 === 0 && made < count) {
      const badge = document.createElement("span");
      badge.className = "badge";
      badge.dataset.depth = shape.has("holes") ? "-4" : "4";
      badge.textContent = "New";
      card.append(badge);
      made++;
    }
    grid.append(card);
    i++;
  }
  // Every k-th card glows, so emitters are spread down the page.
  const cards = grid.querySelectorAll<HTMLElement>(".card");
  if (effects) {
    for (const [k, card] of cards.entries()) {
      const [material, background] = EFFECT_MATERIALS[k % EFFECT_MATERIALS.length] ?? ["matte", ""];
      card.dataset.material = material;
      if (background) card.style.background = background;
    }
  }
  if (latest) {
    let backlit = 0;
    for (const [k, card] of cards.entries()) {
      // Every fourth card's heading casts the shadow of its letters.
      if (latestOn.has("letters") && k % 4 === 1)
        card.querySelector("h2")?.setAttribute("data-depth-shape", "text");
      // Every fifth badge is lit from behind (at most `backlights=N` of them,
      // to tell a per-light cost from a fixed one: roadmap 17.4).
      const badge = card.querySelector<HTMLElement>(".badge");
      if (latestOn.has("backlight") && badge && k % 5 === 0 && backlit < maxBacklights) {
        badge.dataset.backlight = GLOW_COLORS[k % GLOW_COLORS.length] ?? "";
        backlit++;
      }
    }
    // A screen whose picture lights the page (a canvas as a light source).
    // Painted once: repainting it would re-pack the lights a few times a
    // second, which the idle and ticker stages would count as engine frames.
    if (latestOn.has("screen")) {
      const screen = document.createElement("canvas");
      screen.width = 64;
      screen.height = 36;
      screen.className = "screen";
      screen.dataset.depth = "8";
      screen.dataset.light = "";
      const g = screen.getContext("2d");
      if (g) {
        g.fillStyle = "#2f7bff";
        g.fillRect(0, 0, screen.width, screen.height);
      }
      document.body.append(screen);
    }
  }
  const every = glowing > 0 ? Math.max(1, Math.floor(cards.length / glowing)) : 0;
  for (let g = 0; g < glowing && g * every < cards.length; g++) {
    const card = cards[g * every];
    if (!card) break;
    card.dataset.material = "emissive";
    card.style.background = GLOW_COLORS[g % GLOW_COLORS.length] ?? "";
  }
  $<HTMLElement>("#count").textContent = String(count);
}

const nextFrame = () => new Promise<number>((r) => requestAnimationFrame(r));
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

interface Result {
  env: Record<string, unknown>;
  idle: { ms: number; engineFrames: number };
  ticker: { ticks: number; drawn: number; skipped: number; cpuMs: Summary };
  turn: { frames: number; cpuMs: Summary; layoutReadMs: Summary; leastReadMs: number };
  scroll: {
    frames: number;
    refreshMs: number;
    fps: number;
    dropped: number;
    frameMs: Summary;
    engineCpuMs: Summary;
    layoutReadMs: Summary;
    gpuMs: {
      bin: Summary;
      bounce: Summary | null;
      haze: Summary | null;
      shade: Summary;
      composite: Summary | null;
      total: Summary;
    } | null;
  };
}

function roundSummary(s: Summary): Summary {
  return {
    count: s.count,
    avg: round(s.avg, 3),
    p50: round(s.p50, 3),
    p95: round(s.p95, 3),
    p99: round(s.p99, 3),
    max: round(s.max, 3),
  };
}

async function run(scene: Scene, engineFrames: FrameStats[]): Promise<Result> {
  status.textContent = "Warming up…";
  await sleep(1000);
  // Start-up is over once the shaders have compiled and no frame has come for
  // half a second: on a slow GPU a frame takes that long, and one still on
  // its way was counted as drawn while idle. At most 10 s, so a scene that
  // never rests is measured, and fails, all the same.
  await scene.settled();
  const patience = performance.now() + 10_000;
  for (let last = -1; last !== scene.stats().frames && performance.now() < patience; ) {
    last = scene.stats().frames;
    await scene.gpu?.device.queue.onSubmittedWorkDone();
    await sleep(500);
  }

  // Write the status first and let the frame it causes (any DOM mutation
  // marks the scene dirty) go by, so the idle window measures only idleness.
  status.textContent = "Measuring idle…";
  await nextFrame();
  await nextFrame();
  const idleStart = scene.stats().frames;
  await sleep(1000);
  const idleFrames = scene.stats().frames - idleStart;

  status.textContent = "Ticking…";
  const clock = document.createElement("div");
  clock.className = "clock";
  document.body.append(clock);
  await nextFrame();
  await nextFrame();
  engineFrames.length = 0;
  const tickStart = scene.stats();
  const TICKS = 10;
  for (let i = 0; i < TICKS; i++) {
    clock.textContent = new Date().toISOString().slice(11, 22);
    await sleep(100);
  }
  const tickEnd = scene.stats();
  const tickCpu = engineFrames.map((f) => f.cpuMs);
  clock.remove();

  status.textContent = `Scrolling for ${duration} s…`;
  engineFrames.length = 0;
  const frameMs: number[] = [];
  const gpu: GpuTimings[] = [];
  let lastGpu: GpuTimings | null = null;
  let dir = 1;
  let prev = await nextFrame();
  const end = prev + duration * 1000;
  for (;;) {
    const maxY = document.documentElement.scrollHeight - innerHeight;
    if (window.scrollY + SCROLL_STEP * dir > maxY || window.scrollY + SCROLL_STEP * dir < 0)
      dir = -dir;
    window.scrollBy(0, SCROLL_STEP * dir);
    const now = await nextFrame();
    frameMs.push(now - prev);
    prev = now;
    // GPU timings arrive asynchronously; record each new sample once.
    const g = scene.stats().gpu;
    if (g && g !== lastGpu) {
      gpu.push(g);
      lastGpu = g;
    }
    if (now >= end && (frameMs.length >= MIN_FRAMES || now >= end + MORE_SECONDS * 1000)) break;
  }

  const scrolled = [...engineFrames];

  // Last: it asks for other shaders, which run slowly at first, and those in
  // use are warm while the scroll is measured.
  status.textContent = "Turning a card…";
  const card = $<HTMLElement>(".card:nth-child(3), .card");
  engineFrames.length = 0;
  const turning = performance.now();
  // (Fewer where a frame takes a second, as in software at "high".)
  for (let i = 0; i < TURNS && (i < 4 || performance.now() - turning < 3000); i++) {
    card.style.transform = `perspective(900px) rotateY(${(8 * Math.sin(i / 4)).toFixed(2)}deg)`;
    // Two: on a slow GPU the frame that draws it isn't always the next.
    await nextFrame();
    await nextFrame();
  }
  const turned = engineFrames.filter((f) => f.drawn);
  const turnCpu = turned.map((f) => f.cpuMs);
  const turnRead = turned.map((f) => f.readMs);
  card.style.transform = "";

  const refreshMs = estimateRefreshMs(frameMs);
  const total = frameMs.reduce((s, v) => s + v, 0);
  const stats = scene.stats();
  const device = scene.gpu?.device as (GPUDevice & { adapterInfo?: GPUAdapterInfo }) | undefined;
  const info = device?.adapterInfo;
  const composite = gpu.map((g) => g.compositeMs).filter((v): v is number => v !== null);
  const bounce = gpu.map((g) => g.bounceMs).filter((v): v is number => v !== null);
  const hazeMs = gpu.map((g) => g.hazeMs).filter((v): v is number => v !== null);
  return {
    env: {
      date: new Date().toISOString(),
      userAgent: navigator.userAgent,
      gpu: info
        ? { vendor: info.vendor, architecture: info.architecture, description: info.description }
        : null,
      devicePixelRatio: devicePixelRatio,
      viewport: [innerWidth, innerHeight],
      elements: n,
      emissive,
      haze,
      effects,
      slabs: stats.slabs,
      quality,
      lightingSize: stats.lightingSize,
    },
    idle: { ms: 1000, engineFrames: idleFrames },
    ticker: {
      ticks: TICKS,
      drawn: tickEnd.frames - tickStart.frames,
      skipped: tickEnd.skippedFrames - tickStart.skippedFrames,
      cpuMs: roundSummary(summarize(tickCpu)),
    },
    turn: {
      frames: turned.length,
      cpuMs: roundSummary(summarize(turnCpu)),
      layoutReadMs: roundSummary(summarize(turnRead)),
      leastReadMs: round(Math.min(...turnRead), 3),
    },
    scroll: {
      frames: frameMs.length,
      refreshMs: round(refreshMs, 2),
      fps: round((frameMs.length / total) * 1000, 1),
      dropped: droppedFrames(frameMs, refreshMs),
      frameMs: roundSummary(summarize(frameMs)),
      engineCpuMs: roundSummary(summarize(scrolled.map((f) => f.cpuMs))),
      layoutReadMs: roundSummary(summarize(scrolled.map((f) => f.readMs))),
      gpuMs: gpu.length
        ? {
            bin: roundSummary(summarize(gpu.map((g) => g.binMs))),
            bounce: bounce.length ? roundSummary(summarize(bounce)) : null,
            haze: hazeMs.length ? roundSummary(summarize(hazeMs)) : null,
            shade: roundSummary(summarize(gpu.map((g) => g.shadeMs))),
            composite: composite.length ? roundSummary(summarize(composite)) : null,
            total: roundSummary(summarize(gpu.map((g) => g.totalMs))),
          }
        : null,
    },
  };
}

function render(result: Result) {
  const s = result.scroll;
  const row = (label: string, v: Summary | null | undefined) =>
    v
      ? `<tr><td>${label}</td><td>${v.avg}</td><td>${v.p50}</td><td>${v.p95}</td><td>${v.max}</td></tr>`
      : "";
  $<HTMLDivElement>("#results").innerHTML = `
    <p><strong>${s.fps} fps</strong> while scrolling · ${s.dropped} dropped of ${s.frames} frames
    (refresh ≈ ${s.refreshMs} ms) · idle engine frames: ${result.idle.engineFrames} ·
    clock ticks: ${result.ticker.drawn} drawn, ${result.ticker.skipped} skipped</p>
    <table>
      <tr><th>ms</th><th>avg</th><th>p50</th><th>p95</th><th>max</th></tr>
      ${row("frame time", s.frameMs)}
      ${row("engine CPU / frame", s.engineCpuMs)}
      ${row("of which layout read", s.layoutReadMs)}
      ${row("GPU bin", s.gpuMs?.bin)}
      ${row("GPU bounce", s.gpuMs?.bounce)}
      ${row("GPU haze", s.gpuMs?.haze)}
      ${row("GPU shade", s.gpuMs?.shade)}
      ${row("GPU composite", s.gpuMs?.composite)}
      ${row("GPU total", s.gpuMs?.total)}
    </table>`;
  const json = $<HTMLPreElement>("#json");
  json.textContent = JSON.stringify(result, null, 2);
  json.hidden = false;
}

buildPage(n, emissive);
const engineFrames: FrameStats[] = [];
// The benchmark measures the WebGPU renderer only: no CSS fallback.
// The effects scene's rig: lights fixed to the viewport, so they stay over
// the page as it scrolls (positioned lamps would be left behind): a sun with
// perspective (packed as a lamp: bloom), a window along the left edge and an
// overhead bar (lights with extent), and a sky brighter from above.
const effectLights = (): LightInput[] => [
  { type: "directional", angle: 135, elevation: 45, parallax: 0.6, haze },
  { type: "edge", side: "left", strength: 0.25 },
  { type: "overhead", strength: 0.2 },
  { type: "ambient", strength: 0.3, gradient: 0.3 },
];
const scene = createScene({
  quality,
  ...(effects ? { lights: effectLights() } : haze > 0 && { light: { haze } }),
  ...(latest && latestOn.has("gloss") ? { floor: { gloss: 0.6 } } : {}),
  renderer: "webgpu",
  worker: params.has("worker"),
  onFrameStats: (f) => engineFrames.push(f),
});

if ((await scene.ready) !== "webgpu") {
  status.textContent = "WebGPU is not available in this browser: nothing to benchmark.";
} else {
  (window as unknown as { penumbra: Scene }).penumbra = scene;
  const start = async () => {
    window.scrollTo(0, 0);
    const result = await run(scene, engineFrames);
    window.scrollTo(0, 0);
    render(result);
    (window as unknown as { __bench: Result }).__bench = result;
    document.body.dataset.benchDone = "";
    status.textContent = "Done. Copy the JSON below to share results.";
  };
  if (params.has("auto")) void start();
  else status.textContent = "Ready. Press Run (the page will reload with your settings).";
}
