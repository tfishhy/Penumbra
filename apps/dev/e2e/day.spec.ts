import { expect, type Page, test } from "@playwright/test";
import { framesDrawn, quiet, samplePixels, waitForScene } from "./pixels.ts";

// Roadmap 52.1: `time`, a day that passes as the page is read.
test.use({ viewport: { width: 900, height: 560 } });

type Sun = { type: string; angle: number; strength: number; color: string };
type Scene = { theme: string; lights: Sun[]; setTime(t: string | null): void };
const scene = (page: Page) =>
  page.evaluate(() => {
    const { penumbra } = window as unknown as { penumbra: Scene };
    const sun = penumbra.lights.find((l) => l.type === "directional");
    return { theme: penumbra.theme, angle: sun?.angle ?? 0, strength: sun?.strength ?? 0 };
  });
const to = async (page: Page, share: number) => {
  await page.evaluate((f) => {
    const { scrollHeight } = document.documentElement;
    window.scrollTo(0, f * (scrollHeight - innerHeight));
  }, share);
  // (The scroll is heard with the next frame, which a busy GPU keeps waiting.)
  await page.waitForTimeout(250);
  await quiet(page);
};

for (const query of ["", "?renderer=css"])
  test(`the sun crosses the page as it is read ${query}`, async ({ page }) => {
    await waitForScene(page, `/day.html${query}`);
    const morning = await scene(page);
    expect(morning.angle).toBeLessThan(115); // its shadows point right
    expect(morning.theme).toBe("light");
    await to(page, 0.37); // noon
    const noon = await scene(page);
    expect(Math.abs(noon.angle - 180)).toBeLessThan(8);
    expect(noon.strength).toBeGreaterThan(morning.strength + 0.1);
    await to(page, 0.7);
    expect((await scene(page)).angle).toBeGreaterThan(235); // left
    await to(page, 1);
    const night = await scene(page);
    expect(night.strength).toBeLessThan(0.2);
    await expect.poll(async () => (await scene(page)).theme).toBe("dark");
    await quiet(page);
    const [corner = [0, 0, 0]] = await samplePixels(page, [[880, 540]]);
    expect(Math.max(...corner)).toBeLessThan(40);
    // And back; at rest nothing is drawn.
    await to(page, 0);
    await expect.poll(async () => (await scene(page)).theme).toBe("light");
    expect((await scene(page)).angle).toBeCloseTo(morning.angle, 1);
    await quiet(page);
    const frames = await framesDrawn(page);
    await page.waitForTimeout(1000);
    expect(await framesDrawn(page)).toBe(frames);
  });

test("reduced motion: the sun stands still", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await waitForScene(page, "/day.html");
  const top = await scene(page);
  await to(page, 0.9);
  expect((await scene(page)).angle).toBe(top.angle);
});

test("the visitor's own clock, and one hour", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-06-01T08:00:00") });
  await waitForScene(page, "/day.html");
  const set = async (time: string | null) => {
    await page.evaluate(
      (t) => document.querySelector("penumbra-scene")?.setAttribute("time", t ?? ""),
      time,
    );
    await page.waitForTimeout(100);
    return (await scene(page)).angle;
  };
  const eight = await set("now");
  expect(eight).toBeLessThan(140);
  await page.clock.fastForward(4 * 60 * 60 * 1000);
  await expect.poll(async () => (await scene(page)).angle).toBeGreaterThan(eight + 40);
  expect(await set("17:30")).toBeGreaterThan(240);
});
