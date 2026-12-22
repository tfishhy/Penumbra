import { expect, test } from "@playwright/test";
import {
  advance,
  drawn,
  type Rgb,
  samplePixels,
  waitForScene,
  waitForStillScene,
} from "./pixels.ts";

// Roadmap 12.4: setNight and setLights with a duration ease from what is
// shown to the new setting instead of cutting. "In between" is checked
// loosely: part way through, the page is neither where it started nor where
// it ends. The page's clock is held still (waitForStillScene, roadmap 22.1):
// software rendering draws a frame every second or more while a fade runs,
// so in real time "1.2 s in" was whenever a screenshot got its turn.
const luma = ([r, g, b]: Rgb) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
type Win = {
  penumbra: {
    setNight(n: number, o?: { duration?: number }): void;
    setLights(l: unknown[], o?: { duration?: number }): void;
    lights: { type: string; color: string }[];
  };
};

test("setNight with a duration dims the room gradually", async ({ page }) => {
  await waitForStillScene(page, "/lab.html?light=lamp&haze=0&theme=light");
  await advance(page, 600);
  const far: [number, number][] = [[1200, 120]];
  const [day = 0] = (await samplePixels(page, far)).map(luma);
  await page.evaluate(() => (window as unknown as Win).penumbra.setNight(1, { duration: 10000 }));
  // The ease chunk loads in real time; 500 ms was too little under a
  // loaded run (25.4).
  await page.waitForTimeout(2000);
  // The fade's first frame asks for its effect (night, a hue), whose
  // shaders compile in the background: draw it, then wait until they can.
  await advance(page, 32);
  await page.evaluate(() =>
    (window as unknown as { penumbra: { settled(): Promise<void> } }).penumbra.settled(),
  );
  await advance(page, 3000); // 30 % of the way: smoothstep 0.22
  const [mid = 0] = (await samplePixels(page, far)).map(luma);
  await advance(page, 10000);
  const [night = 0] = (await samplePixels(page, far)).map(luma);
  test.info().annotations.push({ type: "night", description: `${day} → ${mid} → ${night}` });
  expect(night).toBeLessThan(day - 60);
  expect(mid).toBeLessThan(day - 8);
  expect(mid).toBeGreaterThan(night + 8);
});

test("setLights with a duration shifts a lamp's colour through the colours between", async ({
  page,
}) => {
  await waitForStillScene(page, "/lab.html?light=lamp&haze=0&theme=dark");
  const red = await page.evaluate(() => {
    const p = (window as unknown as Win).penumbra;
    const lights = p.lights.map((l) => (l.type === "point" ? { ...l, color: "#ff2020" } : l));
    p.setLights(lights);
    return lights;
  });
  // The coloured lamp's shaders compile in the background.
  await page.evaluate(() =>
    (window as unknown as { penumbra: { settled(): Promise<void> } }).penumbra.settled(),
  );
  await advance(page, 800);
  // Just beside the lamp, where its colour shows most.
  const at: [number, number][] = await page.evaluate(() => {
    const l = (window as unknown as Win).penumbra.lights.find(
      (x) => x.type === "point",
    ) as unknown as {
      x: number;
      y: number;
    };
    return [[l.x + 60, l.y - window.scrollY + 60]];
  });
  const warmth = ([r, , b]: Rgb) => r - b;
  const [start = 0] = (await samplePixels(page, at)).map(warmth);
  await page.evaluate(
    (lights) =>
      (window as unknown as Win).penumbra.setLights(
        lights.map((l) => (l.type === "point" ? { ...l, color: "#2040ff" } : l)),
        { duration: 10000 },
      ),
    red,
  );
  // The ease chunk loads in real time; 500 ms was too little under a
  // loaded run (25.4).
  await page.waitForTimeout(2000);
  // The fade's first frame asks for its effect (night, a hue), whose
  // shaders compile in the background: draw it, then wait until they can.
  await advance(page, 32);
  await page.evaluate(() =>
    (window as unknown as { penumbra: { settled(): Promise<void> } }).penumbra.settled(),
  );
  await advance(page, 3000); // 30 % of the way: smoothstep 0.22
  const [mid = 0] = (await samplePixels(page, at)).map(warmth);
  await advance(page, 10000);
  const [end = 0] = (await samplePixels(page, at)).map(warmth);
  test.info().annotations.push({ type: "colour", description: `${start} → ${mid} → ${end}` });
  expect(end).toBeLessThan(start - 30);
  expect(mid).toBeLessThan(start - 5);
  expect(mid).toBeGreaterThan(end + 5);
});

test("under reduced motion the change is immediate", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await waitForScene(page, "/lab.html?light=lamp&haze=0&theme=light");
  await page.waitForTimeout(600);
  const far: [number, number][] = [[1200, 120]];
  const [day = 0] = (await samplePixels(page, far)).map(luma);
  // Once night's shader is there: well before the 20 s it was asked to take.
  await drawn(page, () =>
    page.evaluate(() => (window as unknown as Win).penumbra.setNight(1, { duration: 20000 })),
  );
  const [after = 0] = (await samplePixels(page, far)).map(luma);
  test.info().annotations.push({ type: "night", description: `${day} → ${after}` });
  expect(after).toBeLessThan(day - 60);
});
