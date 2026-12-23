import { expect, type Page, test } from "@playwright/test";
import { framesDrawn, quiet, samplePixels, waitForScene } from "./pixels.ts";

// Roadmap 54: pages made of web components. What a component is drawn as is
// a box in its shadow root, and what is marked in there no selector finds.
test.use({ viewport: { width: 900, height: 600 } });

/** Components as a design system writes them, each with `inner` in its shadow root. */
const define = (page: Page) =>
  page.evaluate(() => {
    const component = (name: string, css: string, inner: string) =>
      customElements.define(
        name,
        class extends HTMLElement {
          connectedCallback() {
            if (this.shadowRoot) return;
            this.attachShadow({ mode: "open" }).innerHTML = `<style>${css}</style>${inner}`;
          }
        },
      );
    // Its box, its colour and its corners inside, with a shadow of its own.
    component(
      "x-card",
      ":host{display:block} .c{height:100%;background:#fff;border-radius:50px;box-shadow:0 1px 2px #0002}",
      '<div class="c"><slot></slot></div>',
    );
    // Marked in there by whoever wrote it.
    component(
      "x-panel",
      ":host{display:block} .c{height:100%;background:#fff}",
      '<div class="c" data-depth="14"><slot></slot></div>',
    );
    // A field under its label: the box is a part of the element.
    component(
      "x-field",
      ":host{display:block} .l{height:60px} .f{height:60px;background:#fff}",
      '<div class="l">Name</div><div class="f"></div>',
    );
  });
const put = (page: Page, html: string, css = "") =>
  page.evaluate(
    ({ html, css }) => {
      document.querySelector("#toolbar")?.remove();
      const style = document.createElement("style");
      style.textContent = `.stage > * { position: absolute; top: 200px; width: 160px; height: 120px } ${css}`;
      document.head.append(style);
      const stage = document.querySelector<HTMLElement>(".stage");
      if (!stage) return;
      stage.className = "stage";
      stage.innerHTML = html;
      const { penumbra } = window as unknown as { penumbra: { setLights(l: object[]): void } };
      penumbra.setLights([
        { type: "directional", angle: 90, elevation: 45, strength: 0.7, softness: 0.05 },
      ]);
    },
    { html, css },
  );
/** How much darker than the page it is at each point. */
const shade = async (page: Page, points: [number, number][]) => {
  const [bare = [0, 0, 0], ...at] = await samplePixels(page, [[880, 560], ...points]);
  return at.map((c) => bare[1] - c[1]);
};
const SHOWN = 40;

for (const renderer of ["webgpu", "css"]) {
  test.describe(renderer, () => {
    test.beforeEach(async ({ page }) => {
      await waitForScene(page, `/lab.html?light=sun&theme=light&haze=0&renderer=${renderer}`);
    });

    test("a component's shadow has the shape of the box inside it", async ({ page }) => {
      await define(page);
      await put(
        page,
        '<x-card data-depth="14" style="left:100px"></x-card><x-field data-depth="14" style="left:400px"></x-field>',
      );
      await page.waitForTimeout(400);
      await quiet(page);
      // Beside the card, level with its middle; beyond its round corner; beside
      // the field, and beside its label.
      const [side, corner, field, label] = await shade(page, [
        [266, 260],
        [264, 204],
        [566, 290],
        [566, 225],
      ]);
      expect(side).toBeGreaterThan(SHOWN);
      expect(corner).toBeLessThan(6);
      expect(field).toBeGreaterThan(SHOWN);
      expect(label).toBeLessThan(6);
    });

    test("what is marked in a shadow root is lit, and what it is given to show", async ({
      page,
    }) => {
      await define(page);
      await put(
        page,
        `<x-panel style="left:100px"><b data-depth="10" style="position:absolute;left:40px;top:30px;width:60px;height:50px;background:#eee"></b></x-panel>
         <x-panel class="off" style="left:400px"></x-panel>`,
      );
      await page.waitForTimeout(400);
      await quiet(page);
      const [panel, chip, other] = await shade(page, [
        [266, 260],
        [205, 255],
        [566, 260],
      ]);
      expect(panel).toBeGreaterThan(SHOWN);
      expect(chip).toBeGreaterThan(SHOWN);
      expect(other).toBeGreaterThan(SHOWN);
      // A change in there, which no observer of the page's hears of.
      await page.evaluate(() => {
        const inner = document.querySelector(".off")?.shadowRoot?.querySelector(".c");
        inner?.removeAttribute("data-depth");
      });
      await page.waitForTimeout(200);
      await quiet(page);
      expect((await shade(page, [[566, 260]]))[0]).toBeLessThan(6);
    });

    test("components whose code comes later, and ones added later", async ({ page }) => {
      await put(page, '<x-card data-depth="14" style="left:100px"></x-card>');
      await page.waitForTimeout(300);
      await define(page);
      await page.evaluate(() => {
        document
          .querySelector(".stage")
          ?.insertAdjacentHTML(
            "beforeend",
            '<div style="left:400px"><x-panel style="height:120px"></x-panel></div>',
          );
      });
      await page.waitForTimeout(400);
      await quiet(page);
      const [side, corner, panel] = await shade(page, [
        [266, 260],
        [264, 204],
        [566, 260],
      ]);
      expect(side).toBeGreaterThan(SHOWN);
      expect(corner).toBeLessThan(6);
      expect(panel).toBeGreaterThan(SHOWN);
    });
  });
}

test("a box that moves in a shadow root takes its shadow along", async ({ page }) => {
  await waitForScene(page, "/lab.html?light=sun&theme=light&haze=0");
  await define(page);
  await put(page, '<x-panel style="left:100px"></x-panel>');
  await page.waitForTimeout(400);
  await quiet(page);
  await page.evaluate(() => {
    const box = document.querySelector("x-panel")?.shadowRoot?.querySelector(".c");
    box?.animate([{ transform: "none" }, { transform: "translateX(400px)" }], {
      duration: 300,
      fill: "forwards",
    });
  });
  await page.waitForTimeout(900);
  await quiet(page);
  const [was, is] = await shade(page, [
    [266, 260],
    [666, 260],
  ]);
  expect(was).toBeLessThan(6);
  expect(is).toBeGreaterThan(SHOWN);
});

test("a card scrolled by a box in a shadow root keeps its shadow", async ({ page }) => {
  await waitForScene(page, "/lab.html?light=sun&theme=light&haze=0");
  await page.evaluate(() => {
    customElements.define(
      "x-scroller",
      class extends HTMLElement {
        connectedCallback() {
          this.attachShadow({ mode: "open" }).innerHTML =
            '<div style="height:100%;overflow:auto"><div style="height:900px;position:relative"><slot></slot></div></div>';
        }
      },
    );
  });
  await put(
    page,
    '<x-scroller style="left:100px;top:100px;width:500px;height:400px"><div data-depth="14" style="position:absolute;left:40px;top:250px;width:160px;height:120px;background:#fff"></div></x-scroller>',
  );
  await page.waitForTimeout(400);
  await quiet(page);
  // (A screenshot has the page read again by itself: count the frames too.)
  const before = await framesDrawn(page);
  await page.evaluate(() => {
    document.querySelector("x-scroller")?.shadowRoot?.firstElementChild?.scrollTo(0, 200);
  });
  await page.waitForTimeout(300);
  await quiet(page);
  expect(await framesDrawn(page)).toBeGreaterThan(before);
  const [was, is] = await shade(page, [
    [306, 440],
    [306, 210],
  ]);
  expect(was).toBeLessThan(6);
  expect(is).toBeGreaterThan(SHOWN);
});

for (const renderer of ["webgpu", "css"]) {
  test(`a scene that is in a shadow root itself (${renderer})`, async ({ page }) => {
    if (renderer === "css")
      await page.addInitScript(() =>
        Object.defineProperty(Navigator.prototype, "gpu", { get: () => undefined }),
      );
    await waitForScene(page, "/element.html");
    await page.evaluate(() => {
      document.querySelector("penumbra-scene")?.remove();
      const app = document.createElement("div");
      app.id = "app";
      app.attachShadow({
        mode: "open",
      }).innerHTML = `<style>.c { position: absolute; left: 100px; top: 300px; width: 160px; height: 120px; background: #fff }</style>
        <penumbra-scene quality="medium"><div class="c" data-depth="20"></div></penumbra-scene>`;
      document.body.append(app);
    });
    await expect(async () => {
      const [shade = [0, 0, 0], open = [0, 0, 0]] = await samplePixels(page, [
        [200, 428],
        [60, 360],
      ]);
      expect(open[1] - shade[1]).toBeGreaterThan(12);
    }).toPass();
  });
}

test("a light in a component's shadow root, and the switch beside it", async ({ page }) => {
  await waitForScene(page, "/element.html");
  await page.evaluate(() => {
    customElements.define(
      "x-lamp",
      class extends HTMLElement {
        connectedCallback() {
          this.attachShadow({ mode: "open" }).innerHTML =
            '<input type="checkbox"><penumbra-light type="point" y="20" radius="300" switch="input"></penumbra-light>';
        }
      },
    );
    const style = "position:absolute;top:400px;width:80px;height:80px";
    document
      .querySelector("penumbra-scene")
      ?.insertAdjacentHTML(
        "beforeend",
        `<x-lamp id="one" style="${style};left:300px"></x-lamp><x-lamp id="two" style="${style};left:500px"></x-lamp>`,
      );
    // One outside of the scene isn't its light.
    document.body.insertAdjacentHTML("beforeend", "<x-lamp checked></x-lamp>");
  });
  const points = () =>
    page.evaluate(() => {
      const el = document.querySelector("penumbra-scene") as unknown as {
        scene: { lights: { type: string; at?: Element }[] };
      };
      return el.scene.lights.filter((l) => l.type === "point").map((l) => l.at?.id);
    });
  await expect.poll(points).toEqual([]);
  await page.locator("#two input").check();
  await expect.poll(points).toEqual(["two"]); // hung from its component
  await page.locator("#one input").check();
  await expect.poll(async () => (await points()).sort()).toEqual(["one", "two"]);
  await page.locator("#two").evaluate((el) => el.remove());
  await expect.poll(points).toEqual(["one"]);
});

test("a page of components, each with a lamp and the button that works it", async ({ page }) => {
  await waitForScene(page, "/component.html");
  const lit = () =>
    page.evaluate(
      () =>
        (window as unknown as { penumbra: { lights: { type: string }[] } }).penumbra.lights.filter(
          (l) => l.type === "point",
        ).length,
    );
  await expect.poll(lit).toBe(2);
  await page.getByRole("switch").nth(1).click();
  await expect.poll(lit).toBe(1);
  await page.getByRole("switch").nth(2).click();
  await expect.poll(lit).toBe(2);
});

test("a component that gets its shadow root later still, as some libraries' do", async ({
  page,
}) => {
  await waitForScene(page, "/lab.html?light=sun&theme=light&haze=0");
  await page.evaluate(() => {
    // Defined at once; its own code arrives after, and tells nobody.
    customElements.define(
      "x-lazy",
      class extends HTMLElement {
        connectedCallback() {
          setTimeout(() => {
            this.attachShadow({ mode: "open" }).innerHTML =
              "<style>:host{display:block} .c{height:100%;background:#fff;border-radius:50px}</style><div class='c'></div>";
          }, 700);
        }
      },
    );
  });
  await put(page, '<x-lazy data-depth="14" style="left:100px"></x-lazy><p id="other">1</p>');
  await page.waitForTimeout(1000);
  // Whatever happens next on the page.
  await page.evaluate(() => {
    document.querySelector("x-lazy")?.classList.add("hydrated");
  });
  await page.waitForTimeout(300);
  await quiet(page);
  const [side, corner] = await shade(page, [
    [266, 260],
    [264, 204],
  ]);
  expect(side).toBeGreaterThan(SHOWN);
  expect(corner).toBeLessThan(6);
});

for (const renderer of ["webgpu", "css"])
  test(`a dialog's panel that fades in, over what dims the page (${renderer})`, async ({
    page,
  }) => {
    await waitForScene(page, `/lab.html?light=sun&theme=light&haze=0&renderer=${renderer}`);
    await page.evaluate(() => {
      // As Shoelace's and Material's: nothing is drawn while it is shut, the
      // panel begins at opacity 0, and its colour is a ::before's.
      customElements.define(
        "x-sheet",
        class extends HTMLElement {
          connectedCallback() {
            this.attachShadow({ mode: "open" }).innerHTML = `<style>
              :host { display: contents } .all { position: fixed; inset: 0; visibility: hidden }
              .all.open { visibility: visible } .dim { position: absolute; inset: 0; background: #0001 }
              .panel { position: absolute; left: 100px; top: 200px; width: 160px; height: 120px }
              .panel::before { content: ""; position: absolute; inset: 0; background: #fff }</style>
              <div class="all"><div class="dim" style="background:#ddd;opacity:.2"></div><div class="panel"></div></div>`;
          }
          show() {
            const inner = this.shadowRoot;
            inner?.querySelector(".all")?.classList.add("open");
            inner
              ?.querySelector(".panel")
              ?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 500 });
          }
        },
      );
    });
    await put(page, '<x-sheet data-depth="14"></x-sheet>');
    await page.waitForTimeout(400);
    await quiet(page);
    await page.evaluate(() =>
      (document.querySelector("x-sheet") as unknown as { show(): void }).show(),
    );
    await page.waitForTimeout(1200);
    await quiet(page);
    const [side, off] = await shade(page, [
      [266, 260],
      [420, 260],
    ]);
    expect(side).toBeGreaterThan(SHOWN);
    expect(Math.abs(off ?? 99)).toBeLessThan(6);
  });

test("a list that opens out of a component is over the card it covers", async ({ page }) => {
  await waitForScene(page, "/lab.html?light=sun&theme=light&haze=0");
  await page.evaluate(() => {
    customElements.define(
      "x-select",
      class extends HTMLElement {
        connectedCallback() {
          this.attachShadow({
            mode: "open",
          }).innerHTML = `<style>.f { height: 100%; background: #fff } .l { display: none; position: absolute; z-index: 2;
              left: 0; top: 130px; width: 160px; height: 150px; background: #fff } .l.open { display: block }</style>
             <div class="f"></div><div class="l"></div>`;
        }
      },
    );
  });
  // A card under the lower half of the list: its shadow ran across that.
  await put(
    page,
    '<x-select data-depth="4" style="left:300px"></x-select><div data-depth="8" style="left:220px;top:400px;background:#fff"></div>',
  );
  await page.waitForTimeout(300);
  await quiet(page);
  await page.evaluate(() =>
    document.querySelector("x-select")?.shadowRoot?.querySelector(".l")?.classList.add("open"),
  );
  await page.waitForTimeout(300);
  await quiet(page);
  const [across = 0, beside = 0] = await shade(page, [
    [386, 450],
    [466, 370],
  ]);
  expect(across).toBeLessThan(2); // the list's own white
  expect(beside).toBeGreaterThan(SHOWN);
});

// Roadmap 102.7: which of two is painted on top is asked of all that overlap, and
// a component doesn't say that what is in its shadow root is on it.
test("what a lit component has in its shadow root stands on it", async ({ page }) => {
  await waitForScene(page, "/lab.html?light=sun&theme=light&haze=0");
  await page.evaluate(() =>
    customElements.define(
      "x-tile",
      class extends HTMLElement {
        connectedCallback() {
          this.attachShadow({ mode: "open" }).innerHTML =
            '<style>:host{display:block;background:#fff}i{position:absolute;left:30px;top:30px;width:70px;height:60px;background:#fff}</style><i data-depth="8"></i>';
        }
      },
    ),
  );
  await put(page, '<x-tile style="left:100px;z-index:1" data-depth="8"></x-tile>');
  await quiet(page);
  // Beside the part in there, on the component; the component's own face; and
  // beside it, on the page, where its shadow is if it is 8 px up and no more.
  const px = await samplePixels(page, [
    [100 + 30 + 70 + 4, 200 + 60],
    [100 + 10, 200 + 110],
    [100 + 160 + 4, 200 + 60],
    [600, 500],
  ]);
  const [[beside = 0] = [], [face = 0] = [], [below = 0] = [], [open = 0] = []] = px;
  test
    .info()
    .annotations.push({ type: "shade", description: `${beside} on ${face}, ${below} on ${open}` });
  expect(face - beside).toBeGreaterThan(30);
  expect(open - below).toBeGreaterThan(30);
});
