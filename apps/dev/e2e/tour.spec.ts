import { expect, test } from "@playwright/test";

// The tour (owner request): every link opens a page the build has, and a
// note survives a reload and is counted.
test("the tour's links open real pages, and notes are kept", async ({ page, request }) => {
  await page.goto("/tour.html");
  const hrefs = await page.$$eval(".links a", (as) => as.map((a) => a.getAttribute("href") ?? ""));
  expect(hrefs.length).toBeGreaterThan(40);
  const pages = [...new Set(hrefs.map((h) => h.split("?")[0] ?? ""))].filter(
    (p) => p !== "bench/", // the benchmark is added beside the site on Pages
  );
  for (const p of pages) {
    const res = await request.get(`/${p}`);
    expect(res.status(), p).toBe(200);
    expect(await res.text(), p).toContain("<title>");
  }
  const first = page.locator("details").first();
  await first.locator("summary").click();
  await first.locator("textarea").fill("The shadow lags on my phone");
  await page.reload();
  await expect(page.locator("#count")).toHaveText("1 note");
  await expect(page.locator("textarea").first()).toHaveValue("The shadow lags on my phone");
});
