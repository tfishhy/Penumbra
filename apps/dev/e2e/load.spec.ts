import { expect, test } from "@playwright/test";

// A page waits for its shaders before it is lit, so it compiles them once, for
// what it has, and only those it draws with. It used to compile a set without
// effects first, throw it away and start again, and always the one that only
// "high" quality uses: 8 where 3 will do.
for (const [quality, wanted] of [
  ["medium", ["fs_composite", "fs_lowres", "fs_upsample"]],
  ["high", ["fs_main"]],
] as const) {
  test(`a page's shaders are compiled once before it is lit (${quality})`, async ({ page }) => {
    await page.addInitScript(() => {
      const labels: string[] = [];
      Object.assign(window, { labels });
      const create = GPUDevice.prototype.createRenderPipelineAsync;
      GPUDevice.prototype.createRenderPipelineAsync = function (descriptor) {
        labels.push(descriptor.label ?? "");
        return create.call(this, descriptor);
      };
    });
    // A glowing element: its effects are known once the page has been read.
    await page.goto(`/standing.html?from=8&count=1&quality=${quality}`);
    await page.locator("#status[data-state='ready']").waitFor({ state: "attached" });
    const labels = await page.evaluate(() => (window as unknown as { labels: string[] }).labels);
    expect(labels.sort()).toEqual(wanted);
  });
}

// A section that fades in as it is scrolled to: its light came on after it,
// compiled for at that moment.
test("what appears later is compiled for before it does", async ({ page }) => {
  await page.addInitScript(() => {
    const labels: string[] = [];
    Object.assign(window, { labels });
    const create = GPUDevice.prototype.createRenderPipelineAsync;
    GPUDevice.prototype.createRenderPipelineAsync = function (descriptor) {
      labels.push(descriptor.label ?? "");
      return create.call(this, descriptor);
    };
  });
  const compiled = () =>
    page.evaluate(async () => {
      const w = window as unknown as { labels: string[]; penumbra: { settled(): Promise<void> } };
      await w.penumbra.settled();
      return w.labels.length;
    });
  // An emissive card with glossy buttons, and one that is a light.
  await page.goto("/standing.html?from=2&count=2&hidden");
  await page.locator("#status[data-state='ready']").waitFor({ state: "attached" });
  // Those of the page as it is, then those of what is to come.
  await expect.poll(compiled).toBe(6);
  await page.evaluate(() => document.body.classList.remove("hidden"));
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          (window as unknown as { penumbra: { stats(): { slabs: number } } }).penumbra.stats()
            .slabs,
      ),
    )
    .toBeGreaterThan(8);
  expect(await compiled()).toBe(6);
});

// A glowing heading held the page up for 1.6 s as it loaded: its letters were
// canvases on the GPU, and copying from there waits for the shaders that are
// being compiled. In memory they are copied at once.
test("letters are drawn in memory, not on the busy GPU", async ({ page }) => {
  await page.addInitScript(() => {
    const kept: boolean[] = [];
    Object.assign(window, { kept });
    const copy = GPUQueue.prototype.copyExternalImageToTexture;
    GPUQueue.prototype.copyExternalImageToTexture = function (from, ...rest) {
      if (from.source instanceof OffscreenCanvas)
        kept.push(
          // (Missing from TypeScript's own types.)
          (
            from.source.getContext("2d") as unknown as {
              getContextAttributes(): { willReadFrequently: boolean };
            }
          ).getContextAttributes().willReadFrequently,
        );
      return copy.call(this, from, ...rest);
    };
  });
  await page.goto("/letters.html?quality=low");
  const kept = () =>
    page.evaluate(() => [...new Set((window as unknown as { kept: boolean[] }).kept)]);
  await expect.poll(kept).toEqual([true]);
});
