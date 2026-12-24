import { expect, type Page, test } from "@playwright/test";
import { box, samplePixels } from "./pixels.ts";

// The gallery: whole example pages in frames, each a page of its own.

type Scened = HTMLElement & {
  scene: { mode: string; theme: string; lights: { type: string }[] } | null;
};

/** The gallery with one example near: the others' frames stay empty, for one software GPU. */
async function open(page: Page, id: string) {
  await page.route(/\/(sites\/\w+|desk|notebook)\.html$/, (route) =>
    route.request().url().endsWith(`${id}.html`) ? route.continue() : route.abort(),
  );
  await page.goto("/gallery.html");
  const fig = page.locator(".lg-shot", { has: page.locator(`iframe[data-src$="${id}.html"]`) });
  await fig.scrollIntoViewIfNeeded();
  const frame = fig.frameLocator("iframe");
  await expect
    .poll(
      () => frame.locator("penumbra-scene").evaluate((el) => (el as Scened).scene?.mode ?? ""),
      { timeout: 90_000 },
    )
    .toBe("webgpu");
  return { fig, frame };
}

test("an example's links and buttons work in its frame", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const { frame } = await open(page, "notebook");
  // A link to a place on the page used to load the gallery into the frame.
  await frame.getByRole("link", { name: /Racks of drying cod/ }).click();
  await page.waitForTimeout(500);
  await expect(frame.locator("h1")).toHaveText("North");
  await expect(frame.locator(".lg-shot")).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("the lighting switches off and on, and the page can be copied", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const { fig, frame } = await open(page, "keel");
  const canvas = frame.locator("canvas[data-penumbra-overlay]");
  await expect(canvas).toHaveCount(1);
  await fig.getByRole("button", { name: "Lighting on" }).click();
  await expect(canvas).toHaveCount(0);
  // Only the light is gone.
  await frame.getByLabel("Move the lamp to a week").fill("4.6");
  await expect(frame.locator("#due")).toHaveText("Week of 31 Mar: 4 things under way");
  await fig.getByRole("button", { name: "Lighting off" }).click();
  await expect(canvas).toHaveCount(1);

  await fig.getByRole("button", { name: "Copy the page" }).click();
  await expect(fig.locator("output")).toHaveText("Page copied");
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied).toContain('<penumbra-light type="point" at="#lamp"');
  expect(copied).toContain('import "penumbra-light/element"');
  expect(copied).not.toContain("data-penumbra");
});

test("a day passes over the analytics page, and its lamp comes on", async ({ page }) => {
  const { fig, frame } = await open(page, "daybook");
  const lamps = () =>
    frame
      .locator("penumbra-scene")
      .evaluate((el) => (el as Scened).scene?.lights.filter((l) => l.type === "point").length);
  expect(await lamps()).toBe(0);
  const corner = async () => {
    const b = await box(page, `#${await fig.getAttribute("id")} .lg-viewport`);
    const [[r = 0] = []] = await samplePixels(page, [[b.x + 14, b.y + b.height - 14]]);
    return r;
  };
  const morning = await corner();
  await frame.getByLabel("Time of day").fill("21");
  await expect(frame.locator("#count")).toHaveText("21:00, 41 orders");
  await expect.poll(lamps).toBe(1);
  await expect.poll(corner, { timeout: 60_000 }).toBeLessThan(morning - 50);
});

test("a deploy's steps go down one after the other", async ({ page }) => {
  const { frame } = await open(page, "halyard");
  const done = frame.locator('.steps .on[data-depth="3"]');
  await expect(done).toHaveCount(4, { timeout: 30_000 });
  await frame.getByRole("button", { name: "Deploy again" }).click();
  await expect(done).toHaveCount(0);
  await expect(frame.locator('.steps .now[data-depth="20"]')).toHaveCount(1);
  await expect(done).toHaveCount(4, { timeout: 30_000 });
});

test("a frame shows its whole page, whatever is pressed in it", async ({ page }) => {
  const { frame } = await open(page, "orchard");
  const at = () => frame.locator("html").evaluate((el) => [scrollY, el.scrollHeight - innerHeight]);
  await expect.poll(at).toEqual([0, 0]);
  await frame.getByRole("link", { name: "Pricing" }).click();
  await frame.getByRole("button", { name: "Send the quote" }).click();
  await page.waitForTimeout(300);
  expect(await at()).toEqual([0, 0]);
});

test("the radio's keys move its dial, and its switches the light", async ({ page }) => {
  const { frame: radio } = await open(page, "desk");
  await radio.getByRole("button", { name: "3" }).click();
  await expect(radio.locator("h1 output")).toHaveText("99.5 MHz");
  await expect(radio.locator("#tune")).toHaveValue("99.5");
  // The knob is where the slider is: at 11.5 of 20 along the scale.
  const at = async () => {
    const dial = await radio.locator(".dial").boundingBox();
    const grab = await radio.locator(".grab").boundingBox();
    if (!dial || !grab) return 0;
    return (grab.x + grab.width / 2 - dial.x) / dial.width;
  };
  await expect.poll(at).toBeCloseTo(0.57, 1);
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

test("the customer who needs an answer stands highest", async ({ page }) => {
  await page.goto("/sites/orchard.html");
  const next = page.locator(".people .next");
  await next.getByRole("button", { name: "Send the quote" }).click();
  await expect(next).toHaveCount(1);
  await expect(next).toContainText("Jonas Lind");
  await expect(next).toHaveAttribute("data-depth", "13");
  await expect(page.locator(".people li").first()).toHaveAttribute("data-depth", "3");
  // The keyboard goes along.
  await expect(next.getByRole("button")).toBeFocused();
});

for (const id of ["orchard", "tandem", "moor"])
  test(`${id} lights, and fits a phone`, async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/sites/${id}.html`);
    await expect(page.locator("#status")).toHaveAttribute("data-state", "ready", {
      timeout: 60_000,
    });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
    expect(errors).toEqual([]);
  });
