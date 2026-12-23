# Browser support

Penumbra runs on the client. Leave the renderer on its default setting, `auto`, to use WebGPU when available and CSS when it cannot start.

## Check the renderer

Use HTTPS or localhost for WebGPU. Availability depends on the browser, device, driver and settings. Check the running scene on the devices you support.

```js
import { createScene } from "penumbra-light";

const scene = createScene({ preset: "studio" });
console.log("Initial renderer", await scene.ready);
// Read scene.mode again if the device loses its GPU connection.
```

| Environment | What to expect |
| --- | --- |
| WebGPU initializes | The canvas draws lighting over the page. Quality adjusts to the device. |
| WebGPU unavailable or initialization fails | The CSS renderer applies shadows and highlights to the HTML. |
| GPU device lost during use | An automatic scene switches to CSS and retains its lights. |
| Forced `renderer: "webgpu"` without a working GPU | The mode becomes `none`. Use this option only when you want to skip the fallback. |
| Server rendering | Render the markup first. Create the scene after mount, or use a [framework binding](frameworks.md). |

## What changes in CSS?

| Feature | WebGPU | CSS |
| --- | --- | --- |
| Elevation and shadows | Shadows can land on other raised surfaces | Layered element shadows approximate the direction and blur |
| Holes, round edges, textures | Lit at every point, letters and icons too | Inset shadows, a tiled background, an SVG filter for letters and icons |
| Cut-out shapes (`clip-path`, `mask`) | Lit and shaded by their outline | An SVG of the outline casts their shadow, over everything it falls on |
| Spotlights, night, a lamp's glow (`glare`) | Per-pixel lighting | The same curves as CSS gradients and small pictures |
| Patterns (blinds, a window, leaves, water) | On every surface at its height, moving if asked | A layer over the page, still |
| Live colours (`colors`, `data-light-colors`) | 30 times a second | 12 times a second; `drift` stays put |
| Coloured lights | Per-pixel lighting | Gradient layers with approximate masking |
| Emissive surfaces | Light spreads to nearby surfaces with occlusion | Local glow |
| Animated light changes | Interpolated with a duration | Switch immediately |
| GPU timestamps | Available on supported devices | Unavailable |

## Before shipping

1. Check the page with `renderer: "css"` and with the scene disabled. Make sure text and focus indicators remain legible.
2. Test keyboard navigation, touch scrolling and a narrow viewport. Give cursor-driven effects a resting state.
3. Try reduced motion and increased contrast. Penumbra respects those preferences, but your own transitions need to handle them too.
4. Measure on a real phone and laptop. See [Phones](phones.md), [Performance](performance.md) and [Troubleshooting](troubleshooting.md).

For the platform requirements, see [MDN's WebGPU overview](https://developer.mozilla.org/en-US/docs/Web/API/WebGPU_API).
