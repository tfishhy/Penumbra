import { expect, test } from "@playwright/test";
import { CONTROLS, controlCode } from "../../../packages/core/src/design-controls.ts";
import { box, quiet, samplePixels, waitForScene } from "./pixels.ts";

// Roadmap 71: the controls in docs/controls.md, as they are, on one page.
test.use({ viewport: { width: 640, height: 900 } });
const lum = ([r = 0, g = 0, b = 0]: number[]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

for (const theme of ["light", "dark"])
  test(`the field is cut in and the key goes down, ${theme}`, async ({ page }) => {
    await waitForScene(page, `/controls.html?theme=${theme}`);
    await page.locator("#field").scrollIntoViewIfNeeded();
    await quiet(page);
    const f = await box(page, "#field input");
    const [wall = 0, floor = 0] = (
      await samplePixels(page, [
        [f.x + 60, f.y + 2],
        [f.right - 40, f.cy],
      ])
    ).map(lum);
    expect(wall).toBeLessThan(floor * 0.93); // the sun is on the upper left
    await page.locator("#key").scrollIntoViewIfNeeded();
    await quiet(page);
    const k = await box(page, "#key button");
    // Its shadow on the card, to the lower right; pressed, it has none.
    const shadow = async () => lum((await samplePixels(page, [[k.cx, k.bottom + 5]]))[0] ?? []);
    const up = await shadow();
    await page.mouse.move(k.cx, k.cy);
    await page.mouse.down();
    await page.waitForTimeout(700);
    await quiet(page);
    expect(await shadow()).toBeGreaterThan(up + (theme === "light" ? 15 : 2));
    await page.mouse.up();
  });

test("they work with the keyboard, without a script", async ({ page }) => {
  await waitForScene(page, "/controls.html?theme=light");
  const toggle = page.getByRole("switch", { name: "Notifications" });
  await expect(toggle).toBeChecked();
  const at = () => page.locator(".ball").evaluate((el) => el.getBoundingClientRect().x);
  const on = await at();
  await toggle.press("Space");
  await expect(toggle).not.toBeChecked();
  await expect.poll(at).toBeLessThan(on - 25);
  const daily = page.getByRole("radio", { name: "Daily" });
  const chosen = () => page.locator(".chosen").evaluate((el) => el.getBoundingClientRect().x);
  const first = await chosen();
  await daily.press("ArrowRight");
  await expect(page.getByRole("radio", { name: "Weekly" })).toBeChecked();
  await expect.poll(chosen).toBeGreaterThan(first + 60);
  await expect(page.getByLabel("Drop your photos here")).toHaveAttribute("type", "file");
});

test("each control's button copies what the command prints, and the page fits a phone", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.setViewportSize({ width: 390, height: 800 });
  await waitForScene(page, "/controls.html?theme=dark");
  const buttons = page.getByRole("button", { name: /^Copy the code of/ });
  expect(await buttons.count()).toBe(CONTROLS.length);
  for (const [i, c] of CONTROLS.entries()) {
    await buttons.nth(i).click();
    await expect(buttons.nth(i)).toHaveText("Copied");
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(controlCode(c.id));
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

for (const renderer of ["", "&renderer=css"])
  test(`the slider's ball follows the pointer and the keys, and its shadow with it${renderer}`, async ({
    page,
  }) => {
    await waitForScene(page, `/controls.html?theme=light${renderer}`);
    const range = page.getByRole("slider", { name: "Volume" });
    await range.scrollIntoViewIfNeeded();
    const rail = await box(page, ".rail");
    // The card under the slot's lower right, where the ball's shadow falls.
    const under = async (x: number) => {
      await quiet(page);
      return lum((await samplePixels(page, [[x + 4, rail.bottom + 3]]))[0] ?? []);
    };
    const to = rail.x + 14 + (rail.right - rail.x - 28) * 0.25;
    const bare = await under(to);
    await page.mouse.click(to, rail.cy);
    await expect(range).toHaveValue("25");
    await page.mouse.move(to, rail.bottom + 300);
    const knob = await box(page, ".bead");
    expect(Math.abs(knob.cx - to)).toBeLessThan(2);
    await expect.poll(() => under(to)).toBeLessThan(bare * 0.95);
    await range.press("End");
    await expect(range).toHaveValue("100");
    expect(Math.abs((await box(page, ".bead")).right - rail.right)).toBeLessThan(1);
    await expect.poll(() => under(to)).toBeGreaterThan(bare * 0.98);
  });

test("in a page that reads from the right they run from the right", async ({ page }) => {
  await waitForScene(page, "/controls.html?theme=light");
  await page.evaluate(() => {
    document.documentElement.dir = "rtl";
  });
  const off = async (a: string, b: string) => {
    const [p, q] = [await box(page, a), await box(page, b)];
    return Math.abs(p.cx - q.cx);
  };
  for (const [n, name] of ["Daily", "Weekly", "Never"].entries()) {
    await page.getByRole("radio", { name }).press("Space");
    await expect.poll(() => off(".chosen", `.choice label:nth-of-type(${n + 1})`)).toBeLessThan(2);
  }
  // On is at the end of the line, here the left.
  const ball = await box(page, ".ball");
  expect(ball.cx).toBeLessThan((await box(page, ".groove")).cx - 10);
  const range = page.getByRole("slider", { name: "Volume" });
  await range.press("Home");
  expect(
    Math.abs((await box(page, ".bead")).right - (await box(page, ".rail")).right),
  ).toBeLessThan(1);
});
