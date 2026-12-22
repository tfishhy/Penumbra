import { expect, test } from "@playwright/test";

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
