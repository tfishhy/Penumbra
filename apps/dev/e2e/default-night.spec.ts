import { expect, test } from "@playwright/test";
import { quiet, type Rgb, samplePixels, waitForScene } from "./pixels.ts";

// Roadmap 19.4: with the default lights, night dims the page. A directional
// light at night is moonlight at its own intensity, so the default rig's
// full-strength sun left night 0.7 with almost nothing to show. Now the
// default sun sets with night (lights a page gives itself stay as given).
// The tutorial's step 4 uses the default lights.
const luma = ([r, g, b]: Rgb) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

test("night dims a page lit by the default lights", async ({ page }) => {
  await waitForScene(page, "/tutorial.html?step=4");
  await quiet(page);
  const FAR: [number, number] = [100, 680];
  const [day] = (await samplePixels(page, [FAR])).map(luma);
  await page.evaluate(() =>
    (window as unknown as { penumbra: { setNight(n: number): void } }).penumbra.setNight(0.7),
  );
  await page.waitForTimeout(100);
  await quiet(page);
  const [night] = (await samplePixels(page, [FAR])).map(luma);
  test.info().annotations.push({ type: "night", description: `${day} → ${night}` });
  expect((day ?? 0) - (night ?? 0)).toBeGreaterThan(40);
});

// Roadmap 47.5: the setting sun left a grey veil on a dark page, which grew
// lighter as its night fell.
test("a dark page only gets darker as its night falls", async ({ page }) => {
  await waitForScene(page, "/switches.html");
  await page.locator("#lamp").uncheck();
  await page.locator("#sign").uncheck();
  const levels: number[] = [];
  for (const night of [0, 0.3, 0.55, 0.8, 1]) {
    await page.evaluate((n) => {
      const scene = document.querySelector("penumbra-scene");
      scene?.setAttribute("transition", "0");
      scene?.setAttribute("night", String(n));
    }, night);
    await page.waitForTimeout(300);
    await quiet(page);
    levels.push((await samplePixels(page, [[960, 620]])).map(luma)[0] ?? 0);
  }
  test.info().annotations.push({ type: "levels", description: levels.join(" ") });
  for (const [i, level] of levels.entries())
    if (i > 0) expect(level).toBeLessThanOrEqual((levels[i - 1] ?? 0) + 1);
  expect(levels.at(-1)).toBeLessThan((levels[0] ?? 0) - 5);
});

test("the room's switch turns the page's theme and its lights", async ({ page }) => {
  await waitForScene(page, "/switches.html");
  const at = async () => {
    await page.waitForTimeout(700);
    await quiet(page);
    return page.evaluate(
      () => (window as unknown as { penumbra: { theme: string; night: number } }).penumbra.theme,
    );
  };
  expect(await at()).toBe("dark");
  await page.locator("#room").check();
  expect(await at()).toBe("light");
  await page.locator("#room").uncheck();
  expect(await at()).toBe("dark");
});
