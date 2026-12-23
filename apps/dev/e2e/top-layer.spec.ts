import { expect, type Page, test } from "@playwright/test";
import { framesDrawn, quiet, samplePixels, waitForScene } from "./pixels.ts";

// Roadmap 45.1: dialogs and popovers sit in the browser's top layer, above
// every z-index. What is lit in them has its light and shadows there too.
test.use({ viewport: { width: 900, height: 600 } });

const SUN = [
  { type: "directional", angle: 150, elevation: 45, strength: 0.7, softness: 0.2 },
  { type: "ambient", strength: 0.2 },
];
const BOX =
  "border:0;padding:0;margin:0;width:300px;height:200px;inset:auto;left:300px;top:200px;background:#fff";

/** A panel (an element of `tag`) with a lit button on it, closed. */
async function open(page: Page, tag: string, query = "") {
  await waitForScene(page, `/lab.html?light=sun&theme=light&haze=0${query}`);
  await page.evaluate(
    ({ tag, box, lights }) => {
      document.querySelector("#toolbar")?.remove();
      const stage = document.querySelector<HTMLElement>(".stage");
      if (!stage) return;
      stage.className = "";
      stage.innerHTML = `<div style="height:2000px">
        <style>#panel::backdrop { background: none }</style>
        <${tag} id="panel" data-depth="30" style="${box}">
          <div id="button" data-depth="14" style="position:absolute;left:100px;top:70px;width:100px;height:50px;background:#fff"></div>
        </${tag}></div>`;
      const { penumbra } = window as unknown as { penumbra: { setLights(l: object[]): void } };
      penumbra.setLights(lights);
    },
    { tag, box: BOX, lights: SUN },
  );
}
const settle = async (page: Page) => {
  await page.waitForTimeout(100);
  await quiet(page);
};
/** How much darker the panel is beside its button than in its far corner. */
const onPanel = async (page: Page, dx = 0, dy = 0) => {
  const points: [number, number][] = [
    [400 + dx - 3, 295 + dy],
    [500 + dx + 3, 295 + dy],
    [450 + dx, 320 + dy + 3],
    [310 + dx, 210 + dy],
  ];
  const [left, right, below, far] = (await samplePixels(page, points)).map((c) => c[1]);
  return (far ?? 0) - Math.min(left ?? 255, right ?? 255, below ?? 255);
};

for (const query of ["", "&worker=1"])
  test(`a button in a modal dialog has its shadow, scrolled too, and the page after it${query && ", in a worker"}`, async ({
    page,
  }) => {
    await open(page, "dialog", query);
    await settle(page);
    const closed = await page.screenshot();
    await page.evaluate(() => (document.querySelector("#panel") as HTMLDialogElement).showModal());
    await settle(page);
    expect(await onPanel(page)).toBeGreaterThan(20);
    await page.evaluate(() => window.scrollTo(0, 500));
    await settle(page);
    expect(await onPanel(page)).toBeGreaterThan(20);
    await page.evaluate(() => {
      (document.querySelector("#panel") as HTMLDialogElement).close();
      window.scrollTo(0, 0);
    });
    await settle(page);
    expect(await page.locator("[popover]").count()).toBe(0);
    expect((await page.screenshot()).equals(closed)).toBe(true);
  });

test("so has one in a popover opened above a dialog", async ({ page }) => {
  await open(page, "dialog");
  await page.evaluate(() => {
    const panel = document.querySelector("#panel") as HTMLDialogElement;
    const tip = document.createElement("div");
    tip.id = "tip";
    tip.popover = "auto";
    tip.style.cssText = panel.style.cssText;
    tip.style.top = "20px";
    tip.innerHTML = panel.innerHTML;
    tip.dataset.depth = "30";
    panel.append(tip);
    panel.showModal();
  });
  await settle(page);
  await page.evaluate(() => (document.querySelector("#tip") as HTMLElement).showPopover());
  await settle(page);
  expect(await onPanel(page, 0, -180)).toBeGreaterThan(20);
  // Showing the lighting closed neither, and Escape still closes the last.
  await page.keyboard.press("Escape");
  await settle(page);
  expect(await page.locator("#tip:popover-open").count()).toBe(0);
  expect(await page.locator("#panel:modal").count()).toBe(1);
  expect(await onPanel(page)).toBeGreaterThan(20);
});

test("the light touches neither the dialog's focus nor its clicks", async ({ page }) => {
  await open(page, "dialog");
  await page.evaluate(() => {
    const panel = document.querySelector("#panel") as HTMLDialogElement;
    const b = document.createElement("button");
    b.id = "ok";
    b.style.cssText = "position:absolute;left:10px;top:150px;width:80px;height:30px";
    b.onclick = () => b.setAttribute("aria-pressed", "true");
    panel.append(b);
    panel.showModal();
  });
  await settle(page);
  expect(await page.evaluate(() => document.activeElement?.id)).toBe("ok");
  await page.mouse.click(340, 365);
  await expect(page.locator("#ok")).toHaveAttribute("aria-pressed", "true");
  const size = await page.evaluate(() => document.documentElement.scrollHeight);
  expect(size).toBeLessThan(2100);
});

test("a taller card under a dialog doesn't show through it", async ({ page }) => {
  await open(page, "dialog");
  await page.evaluate(() => {
    const card = document.createElement("div");
    card.dataset.depth = "60";
    card.style.cssText =
      "position:absolute;left:220px;top:240px;width:180px;height:120px;background:#fff";
    document.querySelector(".stage")?.append(card);
    (document.querySelector("#panel") as HTMLDialogElement).showModal();
  });
  await settle(page);
  // Over the card's middle, its shadow's place, and the open face.
  const [card, shadow, face] = await samplePixels(page, [
    [330, 300],
    [350, 372],
    [580, 220],
  ]);
  for (const c of [card, shadow])
    expect(Math.abs((c?.[1] ?? 0) - (face?.[1] ?? 0))).toBeLessThan(3);
});

test("a dialog that isn't lit stays clear of the page's shadows", async ({ page }) => {
  await open(page, "dialog");
  await page.evaluate(() => {
    const panel = document.querySelector("#panel") as HTMLDialogElement;
    panel.removeAttribute("data-depth");
    panel.showModal();
  });
  await settle(page);
  const seen = await samplePixels(page, [
    [310, 210],
    [450, 324],
  ]);
  expect(seen).toEqual([
    [255, 255, 255],
    [255, 255, 255],
  ]);
});

test("a web component's dialog, which is in its shadow root", async ({ page }) => {
  await open(page, "section");
  await page.evaluate((box) => {
    // As Material's: the element marked is outside, the <dialog> in there.
    customElements.define(
      "x-dialog",
      class extends HTMLElement {
        connectedCallback() {
          this.attachShadow({
            mode: "open",
          }).innerHTML = `<style>dialog::backdrop { background: none }</style><dialog style="${box}"><slot></slot></dialog>`;
        }
        show() {
          this.shadowRoot?.querySelector("dialog")?.showModal();
        }
      },
    );
    const panel = document.querySelector("#panel");
    if (!panel) return;
    const dialog = document.createElement("x-dialog");
    dialog.dataset.depth = "30";
    dialog.append(...panel.childNodes);
    panel.replaceWith(dialog);
  }, BOX);
  await settle(page);
  await page.evaluate(() =>
    (document.querySelector("x-dialog") as unknown as { show(): void }).show(),
  );
  await settle(page);
  expect(await onPanel(page)).toBeGreaterThan(20);
});

// Roadmap 107.6: a popover of the page's own markup is there from the start, without a
// box. Opened, nothing on the page changes but a `toggle` that says so.
test("a popover that was there, closed, has a shadow of its own when it opens", async ({
  page,
}) => {
  await waitForScene(page, "/lab.html?light=sun&theme=light&haze=0");
  await page.evaluate(() => {
    document.body.innerHTML = `<style>body { margin: 0; background: #e8e8e8 }
        #pop { inset: auto; left: 200px; top: 150px; margin: 0; border: 0; padding: 0;
          width: 200px; height: 120px; background: #fff }</style>
      <div data-depth="6" style="position:absolute;left:600px;top:150px;width:120px;height:120px;background:#fff"></div>
      <div id="pop" popover data-depth="14">A</div>`;
  });
  await page.waitForTimeout(2500);
  // (Drawn without a picture: taking one adds a stylesheet, and all is read again.)
  const frames = await framesDrawn(page);
  await page.evaluate(() => document.querySelector<HTMLElement>("#pop")?.showPopover());
  await expect.poll(() => framesDrawn(page), { timeout: 15_000 }).toBeGreaterThan(frames);
  await page.waitForTimeout(1500);
  const [near, far] = await samplePixels(page, [
    [300, 274],
    [500, 400],
  ]);
  const shadow = (far?.[0] ?? 0) - (near?.[0] ?? 0);
  test.info().annotations.push({ type: "its shadow", description: `${shadow}` });
  expect(shadow).toBeGreaterThan(20);
});
