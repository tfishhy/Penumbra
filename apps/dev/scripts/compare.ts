// One page in both renderers, next to each other: without WebGPU on the left, with it
// on the right. What differs is wrong in one of them. Most of the faults of Phases 107
// and 108 of the roadmap were found this way, and no test had seen them.
//
//   pnpm build && pnpm --filter @penumbra/dev exec vite preview --port 4173
//   node apps/dev/scripts/compare.ts out.png [settings] [--url=http://localhost:4173]
//
// A word leaves only the scenes whose name has it ("night", "materials"). For each it
// prints the mean difference in levels of 255, and the share of px that are more than
// 25 off. The scenes and their pages are in compare/. On a machine where the right side
// is unlit, set PW_ANGLE=swiftshader (see playwright.config.ts).
//
// The right side takes nearly all of the time. --keep=folder writes its pictures there
// and takes them from there the next time: for work on the left side alone.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { chromium } from "@playwright/test";

interface Scene {
  page: string;
  /** One of the sets of lights in scenes.json, or the name of a preset. */
  lights: string;
  night?: number;
  dark?: boolean;
  /** Run in the page before the picture: a scroll, a dialog. */
  before?: string;
}
interface Engine {
  setLights(lights: object[]): void;
  setPreset(name: string): void;
  settled(): Promise<void>;
  stats(): { frames: number };
  gpu?: { device: { queue: { onSubmittedWorkDone(): Promise<void> } } } | null;
}

const [W, H] = [900, 640];
const LIGHT = "--page:#f2efe9;--ink:#222;--card:#fff;--soft:#666;--field:#eee";
const DARK = "--page:#15171c;--ink:#e6e8ee;--card:#2a2d35;--soft:#a9afbd;--field:#1c1f27";

const words = process.argv.slice(2).filter((a) => !a.startsWith("--"));
const [out = "compare.png", only = ""] = words;
const url =
  process.argv.find((a) => a.startsWith("--url="))?.slice("--url=".length) ??
  "http://localhost:4173";
const keep = process.argv.find((a) => a.startsWith("--keep="))?.slice("--keep=".length);
if (keep) await mkdir(keep, { recursive: true });
const here = join(import.meta.dirname, "compare");
const file = JSON.parse(await readFile(join(here, "scenes.json"), "utf8")) as {
  lights: Record<string, object[]>;
  scenes: Scene[];
};
const nameOf = (s: Scene) =>
  [s.page, s.lights, s.dark ? "dark" : "light", s.night ? `night ${s.night}` : "day"].join(", ");
const scenes = file.scenes.filter((s) => nameOf(s).includes(only));
if (!scenes.length) throw new Error(`no scene has "${only}" in its name`);

/** Pictures of all scenes in one renderer. */
async function shoot(query: string, keep?: string): Promise<string[]> {
  const kept = (s: Scene) =>
    keep &&
    join(
      keep,
      `${JSON.stringify(s)
        .replace(/[^a-z0-9.]+/gi, "-")
        .slice(0, 200)}.png`,
    );
  const browser = await chromium.launch({
    args: [
      "--enable-unsafe-webgpu",
      "--enable-features=Vulkan",
      `--use-angle=${process.env.PW_ANGLE || "vulkan"}`,
      "--use-vulkan=swiftshader",
      "--use-webgpu-adapter=swiftshader",
      "--disable-lcd-text",
    ],
  });
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  page.on("pageerror", (e) => console.error(e.message));
  const shots: string[] = [];
  for (const s of scenes) {
    const place = kept(s);
    const known = place && (await readFile(place, "base64").catch(() => ""));
    if (known) {
      shots.push(known);
      continue;
    }
    const theme = s.dark ? "dark" : "light";
    await page.goto(
      `${url}/lab.html?light=lamp&theme=${theme}&haze=0&quality=medium&night=${s.night ?? 0}${query}`,
    );
    await page.locator("#status[data-state='ready']").waitFor({ timeout: 90_000 });
    await page.evaluate(
      async ([html, colours, lights]) => {
        const { penumbra } = window as unknown as { penumbra: Engine };
        await penumbra.settled();
        document.documentElement.style.cssText = colours;
        document.body.innerHTML = html;
        if (typeof lights === "string") penumbra.setPreset(lights);
        else penumbra.setLights(lights);
      },
      [
        await readFile(join(here, `${s.page}.html`), "utf8"),
        s.dark ? DARK : LIGHT,
        file.lights[s.lights] ?? s.lights,
      ] as const,
    );
    if (s.before) {
      await page.waitForTimeout(700);
      await page.evaluate(s.before);
    }
    await page.mouse.move(500, 330);
    await page.mouse.move(520, 330);
    // Until no frame has come for a while, and what was asked for is drawn.
    await page.evaluate(async () => {
      const { penumbra } = window as unknown as { penumbra: Engine };
      const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
      await wait(600);
      for (let last = -1; last !== penumbra.stats().frames; await wait(400)) {
        last = penumbra.stats().frames;
        await penumbra.settled();
        await penumbra.gpu?.device.queue.onSubmittedWorkDone();
      }
    });
    const shot = await page.screenshot();
    if (place) await writeFile(place, shot);
    shots.push(shot.toString("base64"));
  }
  await browser.close();
  return shots;
}

const [css, gpu] = await Promise.all([shoot("&renderer=css"), shoot("", keep)]);
const browser = await chromium.launch();
const sheet = await browser.newPage({ viewport: { width: 2 * W, height: H * scenes.length } });
await sheet.setContent(
  `<body style="margin:0;display:grid;grid-template-columns:${W}px ${W}px">${scenes
    .flatMap((_, i) => [css[i], gpu[i]])
    .map((shot) => `<img src="data:image/png;base64,${shot}">`)
    .join("")}`,
);
await sheet.screenshot({ path: out });
const off = await sheet.evaluate(() => {
  const pixels = [...document.images].map((image) => {
    const canvas = new OffscreenCanvas(image.width, image.height);
    const context = canvas.getContext("2d") as OffscreenCanvasRenderingContext2D;
    context.drawImage(image, 0, 0);
    return context.getImageData(0, 0, image.width, image.height).data;
  });
  return pixels.flatMap((left, k) => {
    const right = pixels[k + 1];
    if (k % 2 || !right) return [];
    let [sum, far] = [0, 0];
    for (let i = 0; i < left.length; i += 4) {
      let d = 0;
      for (let c = i; c < i + 3; c++) d += Math.abs((left[c] ?? 0) - (right[c] ?? 0)) / 3;
      sum += d;
      if (d > 25) far++;
    }
    const n = left.length / 4;
    return [{ mean: sum / n, far: (100 * far) / n }];
  });
});
await browser.close();
scenes.forEach((s, i) => {
  const { mean = 0, far = 0 } = off[i] ?? {};
  console.log(`${mean.toFixed(1).padStart(5)}  ${far.toFixed(1).padStart(5)} %  ${nameOf(s)}`);
});
