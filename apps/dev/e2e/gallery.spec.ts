import { expect, test } from "@playwright/test";
import { box, samplePixels } from "./pixels.ts";

// The gallery's bar (roadmap 53.1): switches.html, live in the published page.
test("the bar's switches work its lights, and the page can be copied", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/gallery.html");
  await page.locator("#bar").scrollIntoViewIfNeeded();
  const bar = page.frameLocator("#bar iframe");
  const lights = () =>
    bar.locator("penumbra-scene").evaluate((el) => {
      const { scene } = el as HTMLElement & { scene: { theme: string; lights: object[] } | null };
      return scene ? `${scene.theme} ${scene.lights.length}` : "";
    });
  // The sun, the sky and the lamp (the sign is an element's own).
  await expect.poll(lights, { timeout: 30_000 }).toBe("dark 3");
  await bar.locator("#lamp").uncheck();
  await expect.poll(lights).toBe("dark 2");
  await bar.locator("#room").check();
  await expect.poll(lights).toBe("light 2");
  await page.locator("#bar .snippet").click();
  await expect(page.locator("#bar output")).toHaveText("Page copied");
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied).toContain('night-switch="#room"');
  expect(copied).toContain('import "penumbra-light/element"');
  expect(copied).not.toContain("data-penumbra");
  expect(errors).toEqual([]);
});

test("the radio's keys move its dial, and its switches the light", async ({ page }) => {
  await page.goto("/gallery.html");
  await page.locator("#radio").scrollIntoViewIfNeeded();
  const radio = page.frameLocator("#radio iframe");
  const lit = () =>
    radio
      .locator("penumbra-scene")
      .evaluate((el) => (el as HTMLElement & { scene: { mode: string } | null }).scene?.mode);
  await expect.poll(lit, { timeout: 90_000 }).toBe("webgpu");
  await radio.getByRole("button", { name: "3" }).click();
  await expect(radio.locator("h1 output")).toHaveText("99.5 MHz");
  await expect(radio.locator("#tune")).toHaveValue("99.5");
  // The front, between the name and the frequency.
  const front = async () => {
    const b = await box(page, "#radio .lg-viewport");
    const [rgb = [0, 0, 0]] = await samplePixels(page, [[b.cx, b.y + 0.16 * b.height]]);
    return rgb[0];
  };
  const day = await front();
  await radio.getByLabel("Daylight").uncheck();
  await expect.poll(front, { timeout: 90_000 }).toBeLessThan(day - 40);
});

test("the tables' lamps and the records work in their frames", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/gallery.html");
  const lamps = (id: string) =>
    page
      .frameLocator(`#${id} iframe`)
      .locator("penumbra-scene")
      .evaluate((el) => {
        const { scene } = el as HTMLElement & { scene: { lights: { type: string }[] } | null };
        return scene?.lights.filter((l) => l.type === "point").length;
      });
  await page.locator("#tables").scrollIntoViewIfNeeded();
  await expect.poll(() => lamps("tables"), { timeout: 30_000 }).toBe(2);
  await page.frameLocator("#tables iframe").getByRole("switch").first().click();
  await expect.poll(() => lamps("tables")).toBe(1);
  await page.locator("#records").scrollIntoViewIfNeeded();
  await expect.poll(() => lamps("records"), { timeout: 30_000 }).toBe(1);
  const sleeve = page.frameLocator("#records iframe").locator(".records a").first();
  await sleeve.hover({ position: { x: 10, y: 10 } });
  await expect
    .poll(() => sleeve.evaluate((el) => Number(el.style.getPropertyValue("--x"))))
    .toBeLessThan(-0.5);
  expect(errors).toEqual([]);
});

test("the pool's colours light the deck, day and night", async ({ page }) => {
  await page.goto("/gallery.html");
  await page.locator("#pool").scrollIntoViewIfNeeded();
  const pool = page.frameLocator("#pool iframe");
  const state = () =>
    pool.locator("penumbra-scene").evaluate((el) => {
      const { scene } = el as HTMLElement & { scene: { mode: string; theme: string } | null };
      return scene ? `${scene.mode} ${scene.theme}` : "";
    });
  await expect.poll(state, { timeout: 90_000 }).toBe("webgpu dark");
  // The deck, right under the water: lit by it, or not.
  const deck = async () => {
    const b = await box(page, "#pool .lg-viewport");
    const [rgb = [0, 0, 0]] = await samplePixels(page, [
      [b.cx + 0.15 * b.width, b.y + 0.79 * b.height],
    ]);
    return rgb[2];
  };
  await expect.poll(deck, { timeout: 60_000 }).toBeGreaterThan(70);
  await pool.getByLabel("Pool lights").uncheck();
  await expect.poll(deck, { timeout: 60_000 }).toBeLessThan(50);
  await pool.getByLabel("Daylight").check();
  await expect.poll(state).toBe("webgpu light");
});
