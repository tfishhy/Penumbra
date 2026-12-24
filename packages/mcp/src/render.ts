import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, type LaunchOptions, type Page } from "playwright";
import { applyMoves, composeDirection, type DesignOptions } from "../../core/src/design.ts";
import {
  type Box,
  type DimLabel,
  dimLabelsInPage,
  heroInPage,
  labelsInPage,
} from "../../core/src/design-look.ts";
import { annotate, depthRules } from "./annotate.ts";

export interface PreviewInput {
  /** The page to light: an http(s) URL… */
  url?: string;
  /** …or a whole HTML document (or fragment). */
  html?: string;
  /** Viewport, CSS px. Default 1280 × 800. */
  width?: number;
  height?: number;
  /** Options for createScene (lights, theme, night, floor…), as JSON. */
  options?: Record<string, unknown>;
  /** A lighting direction (penumbra-light/design), aimed at the page's hero; `options` win over it. */
  direction?: string;
  /** A colour of the page's own for the direction (DesignFrame.accent). */
  accent?: string;
  /** Moves applied to the scene, in order: "bolder", "softer"… */
  moves?: string[];
  /**
   * Heights to set, CSS selector → px (data-depth). Without it, a page with
   * no data-depth yet gets heights by role (see AUTO_DEPTH).
   */
  depth?: Record<string, number>;
  /**
   * How far to move the page's clock on after the scene is ready, before the
   * second screenshot, ms. Default 1200. The clock is held (roadmap 23.4):
   * fades finish and an animated light (dust, flicker) shows its state at
   * that time, but only a couple of frames are drawn, so an animated page
   * takes no longer than a still one. Timers the page itself set are held
   * the same way.
   */
  settle?: number;
  /** Software WebGPU (SwiftShader), for machines without a GPU. */
  software?: boolean;
}

export interface PreviewResult {
  /** PNG of the page as it is. */
  before: Buffer;
  /** PNG of the page lit by Penumbra. */
  after: Buffer;
  /** The scene's renderer: "webgpu", "css" (no WebGPU: the CSS fallback) or "none". */
  mode: string;
  /** How many elements cast light and shadow. */
  slabs: number;
  /** How many elements were given a height by this preview. */
  marked: number;
  /** The scene options used, after the direction and the moves. */
  options: Record<string, unknown>;
  /** The element the direction was aimed at, document px (null: none found). */
  hero: Box | null;
  /** Text that was readable and no longer is once lit, worst first. */
  dim: DimLabel[];
}

/** Where penumbra-light's built bundle is: PENUMBRA_DIST, else this workspace's. */
export const distDir = (): string =>
  process.env.PENUMBRA_DIST ?? fileURLToPath(new URL("../../core/dist/", import.meta.url));

// The bundle and the HTML are served on the page's own origin, under this
// path, by intercepting requests: no server to start, no port, and pages
// served over https don't block it as mixed content.
const BUNDLE = "/__penumbra__/";
// An HTML string is served from this origin: https, because WebGPU needs a
// secure context (and an http one so the bundle's module imports resolve).
const HTML_ORIGIN = "https://penumbra.preview";

const TYPES: Record<string, string> = {
  ".js": "text/javascript",
  ".map": "application/json",
  ".wgsl": "text/plain",
};

/** The file under `dist` for a bundle request path, or null if it would leave it. */
export function bundleFile(dist: string, pathname: string): string | null {
  const at = pathname.indexOf(BUNDLE);
  if (at < 0) return null;
  const rel = normalize(pathname.slice(at + BUNDLE.length));
  if (rel.startsWith("..") || rel.includes("\0") || rel === "." || rel === "") return null;
  return join(dist, rel);
}

/** A fragment becomes a document; a document is left as it is. */
export function asDocument(html: string): string {
  return /<html[\s>]/i.test(html)
    ? html
    : `<!doctype html><html><head><meta charset="utf-8"></head><body>${html}</body></html>`;
}

/** What draws the page itself, next to the software WebGPU (Chromium's --use-angle). */
export type Angle = "vulkan" | "swiftshader";

/** A canvas that WebGPU clears to white, and nothing else: is it in a screenshot? */
async function drawsCanvas(angle: Angle): Promise<boolean> {
  const browser = await chromium.launch(launchOptions(true, undefined, angle)).catch(() => null);
  if (!browser) return false;
  try {
    const page = await browser.newPage({ viewport: { width: 16, height: 16 } });
    await page.route("**", (route) =>
      route.fulfill({
        contentType: "text/html",
        body: '<body style="margin:0;background:#000"><canvas width="16" height="16">',
      }),
    );
    await page.goto(HTML_ORIGIN);
    // (As text: this package has no types for WebGPU.)
    const empty = await page.screenshot();
    await page.evaluate(`(async () => {
      const device = await (await navigator.gpu.requestAdapter()).requestDevice();
      const context = document.querySelector("canvas").getContext("webgpu");
      context.configure({ device, format: navigator.gpu.getPreferredCanvasFormat() });
      const encoder = device.createCommandEncoder();
      const view = context.getCurrentTexture().createView();
      encoder.beginRenderPass({ colorAttachments: [
        { view, loadOp: "clear", storeOp: "store", clearValue: [1, 1, 1, 1] }] }).end();
      device.queue.submit([encoder.finish()]);
      await device.queue.onSubmittedWorkDone();
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    })()`);
    return !(await page.screenshot()).equals(empty);
  } catch {
    return false;
  } finally {
    await browser.close();
  }
}

let angle: Promise<Angle> | undefined;
/**
 * Which of the two shows a WebGPU canvas here: that depends on the build of Chromium
 * and on the machine. With the wrong one the scene runs, says "webgpu", and the
 * picture is of the page without its light. Tried once, the first time it is needed.
 */
export const softwareAngle = (): Promise<Angle> => {
  angle ??= drawsCanvas("vulkan").then((shows) => (shows ? "vulkan" : "swiftshader"));
  return angle;
};

/**
 * Chromium switches for WebGPU: SwiftShader's software adapter if asked,
 * and an http page's origin treated as secure (WebGPU is https-only, and
 * a dev server on a LAN address is plain http).
 */
export function launchOptions(
  software: boolean,
  url?: string,
  angle: Angle = "vulkan",
): LaunchOptions {
  const args = ["--enable-unsafe-webgpu"];
  if (url?.startsWith("http:")) {
    args.push(`--unsafely-treat-insecure-origin-as-secure=${new URL(url).origin}`);
  }
  if (software) {
    args.push(
      "--enable-features=Vulkan",
      `--use-angle=${angle}`,
      "--use-vulkan=swiftshader",
      "--use-webgpu-adapter=swiftshader",
    );
  }
  return { args };
}

/** Scene options with every light on from the start. */
const lightsOn = (options: Record<string, unknown>) =>
  Array.isArray(options.lights)
    ? {
        ...options,
        lights: options.lights.map((l) => ({
          ...l,
          startUp: undefined,
          delay: undefined,
          when: undefined,
        })),
      }
    : options;

/**
 * Light the page and let it settle on a held clock. The page's clock was
 * installed before it loaded (Playwright's fake timers, running in real
 * time until paused); once the scene is ready it is paused, then moved on
 * by `settle` ms: a jump to 32 ms before the end, then the last 32 ms run
 * normally, so the frames drawn (two) carry the new time. A bare jump
 * would fire the frame due when it started, with that old timestamp.
 * Without this, an animated page asks for a frame every 33 ms and, in
 * software WebGPU, each takes about a second: the screenshot then waits
 * behind a busy GPU (roadmap 22.1 measured 8–20 s for one).
 */
async function light(
  page: Page,
  options: Record<string, unknown>,
  settle: number,
): Promise<{ mode: string; slabs: number }> {
  const base = `${new URL(page.url()).origin}${BUNDLE}`;
  // A string, not a function: a function's import() would be rewritten by
  // whatever compiled this file (a test runner's module loader, a bundler).
  // The picture is of the page once its lights are on: how they come on is
  // taken away first, or a sign that waits to be seen, or was about to
  // strike, would look like one that is broken.
  const script = `(async () => {
    const m = await import(${JSON.stringify(`${base}index.js`)});
    for (const el of document.querySelectorAll("[data-light-start]"))
      el.removeAttribute("data-light-start");
    const lamps = document.querySelectorAll("penumbra-light");
    for (const el of lamps)
      for (const name of ["start-up", "delay", "when"]) el.removeAttribute(name);
    if (lamps.length) await import(${JSON.stringify(`${base}element.js`)});
    const scene = m.createScene(${JSON.stringify(lightsOn(options))});
    globalThis.__penumbraPreview = scene;
    return scene.ready;
  })()`;
  const mode = (await page.evaluate(script)) as string;
  // The clock runs until it is paused at a time still to come; on a busy
  // machine that time can pass before the call arrives, so look further ahead.
  for (let ahead = 50; ; ahead *= 4) {
    const now = (await page.evaluate("Date.now()")) as number;
    try {
      await page.clock.pauseAt(now + ahead);
      break;
    } catch (error) {
      if (ahead > 10_000) throw error;
    }
  }
  const ms = Math.max(Number(settle) || 0, 0);
  if (ms > 32) await page.clock.fastForward(ms - 32);
  await page.clock.runFor(Math.min(ms, 32));
  const slabs = (await page.evaluate("globalThis.__penumbraPreview.stats().slabs")) as number;
  return { mode, slabs };
}

/** The scene to preview: the direction around the hero, the caller's options, then the moves. */
export function sceneFor(
  input: Pick<PreviewInput, "direction" | "accent" | "moves" | "options" | "width" | "height">,
  hero: Box | null,
): Record<string, unknown> {
  let options: Record<string, unknown> = {};
  if (input.direction) {
    const composed = composeDirection(input.direction, {
      width: input.width ?? 1280,
      height: input.height ?? 800,
      ...(hero ? { hero } : {}),
      ...(input.accent ? { accent: input.accent } : {}),
    });
    if (!composed) throw new Error(`No direction "${input.direction}".`);
    options = { ...composed.options };
  }
  options = { ...options, ...input.options };
  return input.moves?.length ? { ...applyMoves(options as DesignOptions, input.moves) } : options;
}

/** Render a page twice, as it is and lit by Penumbra, and return both screenshots. */
export async function renderPreview(input: PreviewInput): Promise<PreviewResult> {
  if (!input.url === !input.html) throw new Error("Give exactly one of url or html.");
  if (input.url && !/^https?:\/\//i.test(input.url)) {
    throw new Error("url must be http(s); pass a local page's HTML as html instead.");
  }
  const dist = distDir();
  const software = input.software ?? false;
  const browser = await chromium.launch(
    launchOptions(software, input.url, software ? await softwareAngle() : undefined),
  );
  try {
    const context = await browser.newContext({
      viewport: { width: input.width ?? 1280, height: input.height ?? 800 },
      // The bundle is injected as a module: a page's CSP must not stop it.
      bypassCSP: true,
    });
    const page = await context.newPage();
    await page.route(`**${BUNDLE}**`, async (route) => {
      const file = bundleFile(dist, new URL(route.request().url()).pathname);
      const body = file ? await readFile(file).catch(() => null) : null;
      if (!file || !body) return route.fulfill({ status: 404, body: "" });
      return route.fulfill({
        status: 200,
        body,
        contentType: TYPES[extname(file)] ?? "application/octet-stream",
        headers: { "access-control-allow-origin": "*" },
      });
    });
    // Fake timers from the start, so the scene's frames can be held later.
    await page.clock.install();
    let target = input.url ?? "";
    if (input.html !== undefined) {
      const html = asDocument(input.html);
      target = `${HTML_ORIGIN}/`;
      await page.route(target, (route) =>
        route.fulfill({ status: 200, body: html, contentType: "text/html" }),
      );
    }
    await page.goto(target, { waitUntil: "load" });
    const marked = await page.evaluate(annotate, {
      rules: depthRules(input.depth),
      onlyIfBare: !input.depth,
    });
    const before = await page.screenshot();
    const hero = await page.evaluate(heroInPage);
    const options = sceneFor(input, hero);
    const labels = await page.evaluate(labelsInPage);
    const { mode, slabs } = await light(page, options, input.settle ?? 1200);
    const after = await page.screenshot();
    // Compared on a page of its own: this one's clock is held.
    const desk = await context.newPage();
    const dim = await desk.evaluate(dimLabelsInPage, {
      before: before.toString("base64"),
      after: after.toString("base64"),
      labels,
    });
    return { before, after, mode, slabs, marked, options, hero, dim };
  } finally {
    await browser.close();
  }
}
