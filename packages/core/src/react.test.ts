import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Depth, DepthProvider } from "./react.ts";

// Vitest runs these in Node: no DOM. Server rendering must work there, as
// in Next.js, so these also prove nothing touches `document` during render.

describe("<Depth>", () => {
  it("renders the engine's data attributes on a div", () => {
    const html = renderToString(createElement(Depth, { z: 8, className: "card" }, "Hi"));
    expect(html).toBe('<div class="card" data-depth="8">Hi</div>');
  });

  it("renders any element, with material, emission and animation", () => {
    const html = renderToString(
      createElement(
        Depth<"button">,
        {
          as: "button",
          z: 4,
          material: "emissive",
          emission: "#7c5cff",
          animated: true,
          type: "button",
        },
        "Buy",
      ),
    );
    expect(html).toBe(
      '<button type="button" data-depth="4" data-material="emissive" data-emission="#7c5cff" data-depth-animated="">Buy</button>',
    );
  });
});

describe("<Depth> with the newer attributes", () => {
  it("maps hover, press, shape, light and backlight", () => {
    const html = renderToString(
      createElement(
        Depth<"h1">,
        {
          as: "h1",
          z: 6,
          hover: 12,
          press: 2,
          bevel: 6,
          texture: "fine linen",
          curl: "12 bottom",
          shape: "text",
          light: "#ffb347",
          backlight: true,
        },
        "Studio",
      ),
    );
    expect(html).toBe(
      '<h1 data-depth="6" data-depth-hover="12" data-depth-press="2" data-bevel="6" data-texture="fine linen" data-curl="12 bottom" data-depth-shape="text" data-light="#ffb347" data-backlight="">Studio</h1>',
    );
  });

  it("leaves them out when off: no shape attribute for a box, none for false", () => {
    const html = renderToString(
      createElement(Depth, { z: 2, shape: "box", light: false, backlight: false }, "x"),
    );
    expect(html).toBe('<div data-depth="2">x</div>');
  });

  it("writes a bare data-light for true (a screen lights in what it shows)", () => {
    const html = renderToString(
      createElement(Depth<"canvas">, { as: "canvas", z: 4, light: true }),
    );
    expect(html).toBe('<canvas data-depth="4" data-light=""></canvas>');
  });
});

describe("<DepthProvider>", () => {
  it("renders its children on the server without creating a scene", () => {
    const html = renderToString(
      createElement(DepthProvider, { theme: "dark" }, createElement(Depth, { z: 2 }, "x")),
    );
    expect(html).toBe('<div data-depth="2">x</div>');
  });
});
