import { expect, type Page, test } from "@playwright/test";
import { waitForScene } from "./pixels.ts";

// Roadmap 46.5: `theme: "page"` follows what the page shows.
type Scene = { theme: string; setTheme(t: string): void; settled(): Promise<void> };
const theme = (page: Page) =>
  page.evaluate(() => (window as unknown as { penumbra: Scene }).penumbra.theme);

async function open(page: Page, css: string) {
  await waitForScene(page, "/lab.html?light=sun&theme=light&renderer=css");
  await page.evaluate(async (css) => {
    document.documentElement.removeAttribute("style");
    document.body.removeAttribute("style");
    document.documentElement.className = "";
    const style = document.createElement("style");
    style.textContent = css;
    document.head.append(style);
    const { penumbra } = window as unknown as { penumbra: Scene };
    penumbra.setTheme("page");
    await penumbra.settled();
  }, css);
}

test("a class on <html>, with a transition", async ({ page }) => {
  await open(
    page,
    `body { background: oklch(0.98 0.01 90) !important; transition: background-color 0.2s }
     .dark body { background: oklch(0.2 0.02 270) !important }`,
  );
  expect(await theme(page)).toBe("light");
  await page.evaluate(() => document.documentElement.classList.add("dark"));
  await expect.poll(() => theme(page)).toBe("dark");
  await page.evaluate(() => document.documentElement.classList.remove("dark"));
  await expect.poll(() => theme(page)).toBe("light");
});

test("the system's theme, on a page that follows it, and on one that doesn't", async ({ page }) => {
  await open(
    page,
    `html, body { background: none !important; color-scheme: normal } html { color-scheme: light dark !important }`,
  );
  expect(await theme(page)).toBe("light");
  await page.emulateMedia({ colorScheme: "dark" });
  await expect.poll(() => theme(page)).toBe("dark");
  // A light page stays lit as one, whatever the system says.
  await page.evaluate(() => document.body.style.setProperty("background", "#fff", "important"));
  await expect.poll(() => theme(page)).toBe("light");
});
