import { expect, type Page, test } from "@playwright/test";
import { advance, framesDrawn, samplePixels, waitForStillScene } from "./pixels.ts";

// Roadmap 35.1: how the light of an element comes on.
test.use({ viewport: { width: 900, height: 600 } });

async function open(page: Page, attrs: string) {
  await waitForStillScene(page, "/lab.html?light=sun&theme=dark&haze=0");
  await page.evaluate(async (attrs) => {
    document.querySelector("#toolbar")?.remove();
    const stage = document.querySelector<HTMLElement>(".stage");
    if (stage) stage.className = "";
    if (stage)
      stage.innerHTML = `<div style="height:2400px"></div><div id="sign" data-depth="8" data-light="#ff7a1f" ${attrs} style="position:absolute;left:300px;top:160px;width:200px;height:80px;border-radius:12px;background:#ff7a1f"></div>`;
  }, attrs);
  // Its code arrives in real time; the clock is held.
  for (let i = 0; i < 3; i++) {
    await page.waitForTimeout(300);
    await advance(page, 32);
    await page.evaluate(() =>
      (window as unknown as { penumbra: { settled(): Promise<void> } }).penumbra.settled(),
    );
  }
}
/** How orange the page is under the sign. */
async function glowOf(page: Page) {
  const [[r, , b] = [0, 0, 0]] = await samplePixels(page, [[400, 262]]);
  return r - b;
}

test("a sign strikes, light and face together, then costs nothing", async ({ page }) => {
  await open(page, 'data-light-start="neon 400"');
  const steps: number[] = [];
  for (let t = 0; t < 1700; t += 100) {
    steps.push(await glowOf(page));
    await advance(page, 100);
  }
  const glow = await glowOf(page);
  const show = `${steps.map((g) => g.toFixed(0)).join(" ")} | ${glow}`;
  test.info().annotations.push({ type: "glow", description: show });
  console.log(show);
  expect(steps[0]).toBeLessThan(glow / 4);
  expect(steps.filter((g, i) => g < (steps[i - 1] ?? 0) - 3).length).toBeGreaterThan(0);
  await advance(page, 200);
  const frames = await framesDrawn(page);
  await advance(page, 1000);
  expect(await framesDrawn(page)).toBe(frames);
  // As one that was always on.
  await page.evaluate(() => document.querySelector("#sign")?.removeAttribute("data-light-start"));
  await page.waitForTimeout(200);
  await advance(page, 200);
  expect(Math.abs((await glowOf(page)) - glow)).toBeLessThan(2);
});

// The element's face is an animation of the browser's, which the held clock
// doesn't hold: its keyframes are checked, not its pixels.
test("its face follows its light, and is left alone after", async ({ page }) => {
  await open(page, 'data-light-start="neon 60000"');
  const face = () =>
    page.evaluate(() => {
      const [a] = (document.querySelector("#sign") as HTMLElement).getAnimations();
      if (!a) return null;
      const effect = a.effect as KeyframeEffect;
      const levels = effect
        .getKeyframes()
        .map((k) => Number(/brightness\(([\d.]+)\)/.exec(String(k.filter))?.[1]));
      const { delay, duration } = effect.getTiming();
      return { levels, delay, duration };
    });
  const now = await face();
  expect(now).toMatchObject({ delay: 60000, duration: 1000 });
  const levels = now?.levels ?? [];
  expect(levels[0]).toBeCloseTo(0.35);
  expect(levels.at(-1)).toBe(1);
  const fall = levels.map((l, i) => Math.max(...levels.slice(0, i + 1)) - l);
  expect(Math.max(...fall)).toBeGreaterThan(0.3); // it goes out between its strikes
  await page.evaluate(() =>
    document.querySelector("#sign")?.setAttribute("data-light-start", "fade"),
  );
  await advance(page, 100);
  await expect.poll(face, { timeout: 10_000 }).toBeNull();
});

test("reduced motion: on at once", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await open(page, 'data-light-start="bulb 60000"');
  expect(await glowOf(page)).toBeGreaterThan(12);
  expect(await page.evaluate(() => document.querySelector("#sign")?.getAnimations().length)).toBe(
    0,
  );
});

test("without WebGPU its face still comes on, and is left alone", async ({ page }) => {
  await page.goto("/lamps.html?theme=dark&renderer=css&lamp=sign");
  await page.waitForSelector('#status[data-state="ready"]');
  const face = () =>
    page.evaluate(() => {
      const el = document.querySelector(".sign") as HTMLElement;
      return [getComputedStyle(el).filter, el.getAnimations().length];
    });
  // Its value says `view`: it waits, dimmed, until half of it is on screen.
  await page.evaluate(() => document.querySelector(".sign")?.scrollIntoView({ block: "center" }));
  await expect.poll(face, { timeout: 15_000 }).toEqual(["none", 0]);
});

test("what a waiting light needs is fetched before anyone gets there", async ({ page }) => {
  const seen = new Set<string>();
  page.on("request", (r) => {
    const m = /\/(glare|ends|haze)[^/]*\.js/.exec(r.url());
    if (m?.[1]) seen.add(m[1]);
  });
  await waitForStillScene(page, "/lab.html?light=sun&theme=dark&haze=0");
  await page.clock.resume();
  expect([...seen]).toEqual([]);
  const under = () => glowOf(page);
  const before = await under();
  await page.evaluate(() => {
    document.querySelector("#toolbar")?.remove();
    const stage = document.querySelector<HTMLElement>(".stage");
    if (stage) stage.className = "";
    if (stage)
      stage.innerHTML = `<div style="height:3000px"></div>
        <b data-depth="8" data-light="#ff7a1f #3060ff" data-glare="0.5" data-light-start="neon view" style="position:absolute;left:300px;top:1500px;width:200px;height:80px"></b>
        <i id="low" style="position:absolute;left:300px;top:2000px;width:20px;height:20px"></i>`;
    (window as unknown as { penumbra: { setLights(l: object[]): void } }).penumbra.setLights([
      { type: "point", at: "#low", haze: 0.4, when: "view" },
      { type: "ambient", strength: 0.3 },
    ]);
  });
  await expect.poll(() => [...seen].sort(), { timeout: 30_000 }).toEqual(["ends", "glare", "haze"]);
  // And none of it shows.
  expect(Math.abs((await under()) - before)).toBeLessThan(6);
});
