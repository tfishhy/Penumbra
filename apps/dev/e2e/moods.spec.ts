import { expect, test } from "@playwright/test";
import { advance, samplePixels, waitForStillScene } from "./pixels.ts";

// The home page's "One page, four moods" (moods.html): the same HTML under
// four kinds of light, each unlike the others.
// (Small, and with the clock held: in software a frame takes over a second,
// and these lights never rest.)
test.use({ viewport: { width: 480, height: 420 } });

for (const renderer of ["webgpu", "css"])
  test(`each mood lights the page its own way (${renderer})`, async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await waitForStillScene(page, `/moods.html?renderer=${renderer}`);
    const corner = async () => {
      const c = await samplePixels(page, [
        [8, 400],
        [472, 90],
      ]);
      return c.flat();
    };
    const seen: number[][] = [];
    for (const name of ["Aurora", "Blinds", "Nightfall", "Live colour"]) {
      const button = page.getByRole("button", { name });
      await button.evaluate((b: HTMLElement) => b.click()); // (a click waits for frames)
      await expect(button).toHaveAttribute("aria-pressed", "true");
      // (The code and the shaders for each arrive in real time.)
      for (let i = 0; i < 3; i++) {
        await advance(page, 900);
        await page.evaluate(() =>
          (window as unknown as { penumbra: { settled(): Promise<void> } }).penumbra.settled(),
        );
      }
      seen.push(await corner());
    }
    test.info().annotations.push({ type: "moods", description: seen.join(" / ") });
    for (const [i, a] of seen.entries())
      for (const b of seen.slice(i + 1))
        expect(Math.max(...a.map((v, k) => Math.abs(v - (b[k] ?? 0))))).toBeGreaterThan(8);
    // The live colours are on the word alone, and only then.
    await expect(page.locator("[data-light-colors]")).toHaveCount(1);
    await page.getByRole("button", { name: "Aurora" }).evaluate((b: HTMLElement) => b.click());
    await expect(page.locator("[data-light-colors]")).toHaveCount(0);
    expect(errors).toEqual([]);
  });

test("the home page has it in a frame, which follows the page's renderer", async ({ page }) => {
  await page.goto("/?renderer=css&mood=lamp");
  await page.locator("iframe.moods-frame").scrollIntoViewIfNeeded();
  const frame = page.frameLocator("iframe.moods-frame");
  await expect(frame.getByRole("button", { name: "Aurora" })).toBeVisible();
  const mode = () =>
    frame
      .locator("body")
      .evaluate(() => (window as unknown as { penumbra: { mode: string } | null }).penumbra?.mode);
  await expect.poll(mode).toBe("css");
});
