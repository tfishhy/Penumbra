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

describe("<DepthProvider>", () => {
  it("renders its children on the server without creating a scene", () => {
    const html = renderToString(
      createElement(DepthProvider, { theme: "dark" }, createElement(Depth, { z: 2 }, "x")),
    );
    expect(html).toBe('<div data-depth="2">x</div>');
  });
});
