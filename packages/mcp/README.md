# @penumbra/mcp

An MCP server for assistants adding depth to a UI with [penumbra-light](../core) (for example with the [penumbra-depth skill](../skill)). Eight tools:

| Tool | | Browser |
|---|---|---|
| [`preview_depth`](#preview_depth) | Renders a page twice, as it is and lit, and returns both screenshots, so the assistant can see what it did. | Chromium |
| [`annotate_depth`](#annotate_depth) | Adds `data-depth` (and obvious materials) to HTML by each element's role, and says what it marked and why. | — |
| [`lint_depth`](#lint_depth) | Warns about depth markup that reads badly once lit. | — |
| `lighting_direction` | Sixteen ways to light a page, each with a source of light, composed around the hero element. Start here for a page that should be memorable. | — |
| `adjust_scene` | Changes scene options with words (bolder, quieter, softer…) and reviews the result, worst first. | — |
| `first_light` | The CSS that gives a page its shadows with the first paint, until the lighting has loaded: for the page's `<head>`, from the scene's options. |
| `copy_lamp` | A finished piece of markup with a light in it (a neon sign, a neon word, a lit mark, a picture light, a reading line, a loading bar, cards that light up), to paste and restyle. | — |
| `copy_control` | A form's control cut into the page or standing out of it (a field, a switch, a choice of three, a key, a checkbox, a meter, a place to drop files), with no script, to paste and restyle. | — |
| [`scene_options`](#scene_options) | Composes `createScene` options for a mood (time of day, indoors or out, dark page, gloss, lamps). | — |

Not published: run it from this repository.

## Run

```sh
pnpm install
pnpm --filter penumbra-light build   # the bundle the tool injects
node packages/mcp/src/server.ts      # stdio; Node 22.18+ runs the TypeScript directly
```

In an MCP client's configuration (Claude Code's `.mcp.json`, Claude Desktop's config):

```json
{
  "mcpServers": {
    "penumbra": { "command": "node", "args": ["/path/to/Penumbra/packages/mcp/src/server.ts"] }
  }
}
```

On a machine without a GPU, pass `software: true` (SwiftShader). `PENUMBRA_DIST` points the tool at another build of penumbra-light. Only `preview_depth` needs the build and Chromium; the other three work on text.

## `preview_depth`

| Argument | |
|---|---|
| `url` | The page, http or https. An http origin (a dev server on a LAN address) is treated as secure, since WebGPU needs one. |
| `html` | A whole document or a fragment, instead of `url`. |
| `width`, `height` | Viewport, CSS px (default 1280 × 800). |
| `options` | `createScene` options as JSON: `{ "preset": "desk-lamp" }`, `{ "theme": "dark", "night": 0.8 }`… |
| `direction`, `moves` | A lighting direction aimed at the page's hero (`[data-hero]`, `#hero`, `.hero`, else the most prominent raised element), and moves to apply to it. |
| `depth` | Heights to set, CSS selector → px: `{ ".card": 8, "dialog": 24 }`. Without it, a page with no `data-depth` yet gets heights by role (header and nav 2, buttons 4, cards 8, popovers and toasts 16, dialogs 24), and a page that has some is left as it is. |
| `settle` | ms to move the page's clock on after the scene is ready, before the second screenshot (default 1200). The clock is held, so fades finish and animated lights (dust, flicker) show their state at that time without the preview waiting on every frame; the page's own timers are held too. |
| `software` | Software WebGPU. |

It returns a line of text (the renderer used, how many elements are lit and how many it gave heights) the scene options used, any text the lighting made hard to read (its contrast before and after, and where), and two PNGs, before then after.

How it works: Chromium (Playwright) loads the page; requests under `/__penumbra__/` on the page's own origin are answered from penumbra-light's `dist` folder, so the bundle loads as a module without a server, a port or mixed content; the page's CSP is bypassed for it. An `html` string is served the same way from `https://penumbra.preview/`.

![Before and after](../../docs/images/roadmap/13.4-mcp-preview.png)

## `annotate_depth`

| Argument | |
|---|---|
| `html` | A whole document or a fragment. |
| `depth` | Your own heights instead of the roles, CSS selector → px. Simple selectors only (a tag, `.class`, `#id`, `[attr]`, `[attr*=v i]` and the other attribute operators, in comma lists); a selector with a combinator or pseudo-class is skipped and named in the reply. |
| `materials` | Add `data-material` where the role makes it obvious (default `true`). |
| `interactive` | Add `data-depth-hover` and `data-depth-press` to buttons (default `true`). |
| `fields` | Cut text inputs, selects and textareas in, `-4` (default `false`; they need a background darker than their card). |

It returns two texts: the HTML with attributes added, and a list of what it marked and why, one line per element. It uses `preview_depth`'s role ladder (header and nav 2, buttons 4 with hover 10 and press 1, cards and panels 8, popovers, menus and toasts 16, dialogs 24), and only the materials the role settles: overlays (popovers, toasts, dialogs) are `frosted`; cards and buttons keep the default.

Without a browser it reads the markup with a small parser (`src/html.ts`): elements, attributes and nesting, with each start tag's place in the source, so attributes are spliced in and everything else comes back byte for byte. Since there is no layout:

- heights are relative to the nearest lit ancestor, as the engine reads them, so a button inside a card gets `4` and ends up 12 above the page;
- an element whose nearest lit ancestor has the same role is a part of it (`card-title` inside `card`), not another card;
- text (headings, paragraphs, spans) gets nothing: it would cast the shadow of its box;
- elements that already have `data-depth` keep it (and their children are measured from it), and nothing ends up more than 64 px above the page.

## `lint_depth`

| Argument | |
|---|---|
| `html` | A whole document, a fragment or a JSX component. |
| `css` | The text of the stylesheets the page links or imports, read like its `<style>`. |
| `disable` | Rule ids to skip. |
| `maxBacklights` | Backlights before the cost warning (default 3). |
| `sceneLights` | Lights the scene already has (default 2, the theme's sun and sky); element lights count toward the 8 after them. |
| `maxLevels` | Distinct heights before the hierarchy note (default 4). |

It returns one line per finding: severity, rule id, line, element and advice. The rules are data (`RULES` in `src/lint.ts`), each with an id:

| Rule | Severity | |
|---|---|---|
| `depth-off-ladder` | error | `data-depth`, `-hover` or `-press` isn't a number from -24 (cut in) to 64. |
| `stack-too-high` | warning | Nested depths add up to more than 64 px above the page. |
| `nested-absolute` | warning | A lit child at least as high as its lit parent (4 px or more): probably written as a height above the page, but `data-depth` is relative. Not menus, tooltips and other overlays, nor a heading's letters. |
| `hover-press-order` | warning | Hover not above the rest height, or press not below it. |
| `too-many-lights` | warning | More element lights (`data-light`, `data-backlight`) than the 8 drawn at once, after the scene's own: fine down a long page, too many on one screen. |
| `backlight-cost` | warning | More than `maxBacklights` backlights: roadmap 13.5 measured 7 at +39% GPU time, about +5–6% each. |
| `text-box-shadow` | warning | Text with a depth casts a rectangle; use `data-depth-shape="text"`, `data-depth-text`, or no depth. Skipped when its inline style, a `bg-` class or the page's CSS gives it a background (a chip). |
| `field-depth` | info | A raised input, select or textarea; fields sit in the surface, flat or cut in. |
| `shape-without-one` | warning | A `data-depth-shape` that does nothing: an unknown one, `alpha` on anything but an image or an inline SVG, or `text` on one of those. |
| `painted-inset` | info | An inset shadow drawn by hand (`shadow-inner`) on a lit page; a `data-depth` below 0 follows the light. |
| `inline-box-shadow` | warning | An inline `box-shadow` on a lit element doubles its shadow. |
| `class-shadow` | warning | A shadow class (Tailwind's `shadow-lg`), or a `box-shadow` in the page's CSS (its `<style>`, or `css`), on a lit element: two shadows, one of which ignores the light. |
| `cut-shadow` | warning | A row that scrolls sideways (a carousel) with no padding: it cuts its cards' shadows off in a straight line. |
| `unlit-dialog` | warning | A `<dialog>` or popover with lit elements on it and no `data-depth` of its own: they stay unlit. |
| `switch-target` | info | A light's `switch` (or `data-light-switch`, `night-switch`) names an id that isn't in the markup. |
| `chase-many` | info | More than one `data-light-chase`. |
| `live-colours` | warning, info | `data-light-colors` without a light, or a round quicker than 4 s; more than one on a page. |
| `bevel-value` | warning | `data-bevel` isn't a number from 1 to 63, or its element has no `data-depth`. |
| `texture-name` | warning | `data-texture` isn't one the engine has. |
| `text-on-texture` | info | A paragraph on a textured surface. |
| `too-many-levels` | info | More than `maxLevels` distinct heights of surfaces; depth reads as hierarchy. What is on a card, controls and overlays don't count. |
| `interactive-no-hover` | info | A raised button or link without hover and press heights (a suggestion). |

It sees the markup, not the page's stylesheet files, so rules about styles read classes, inline `style` attributes and `<style>` elements.

## `scene_options`

| Argument | |
|---|---|
| `time` | Hours since midnight, 0–24 (`17.5` is 17:30). |
| `setting` | `"indoor"` or `"outdoor"`. |
| `dark` | A dark page: `theme: "dark"`. |
| `gloss` | 0–1: `floor: { gloss }`, a polished desk or a wet street. |
| `lamps` | `[{ x, y, temperature?, height? }]`, document px; default 2700 K (a household bulb), 300 px up. |

It returns two texts: the options as JSON (for `createScene`, or `preview_depth`'s `options`) and a note per choice. No presets: each fact becomes one of the engine's documented controls.

- **Outdoors**, the sun is `sunAt(time)` (a faint moon at night), with a sky: plain by day, cool (`#9db4ff`, strength 0.3) from dusk, which also colours the shade.
- **Indoors**, daylight comes in through a window on the sun's side (an `edge` light in `sunAt`'s colour, left in the morning, right in the afternoon, dimmed at dusk), with a room's sky (`gradient` 0.3); from dusk the sky is a warm fill (`#ffd9b0`), lamplight bounced off the walls. A room at night with no lamps gets a ceiling light (`overhead`, 3000 K).
- **Night** follows how far the time is from daylight: 0 from 7:00 to 17:00, easing to full dark 1.5 h past sunset (0.85 outdoors, 0.75 indoors).
- **Lamps** are `point` lights; once the room is dim they get `warmth` (amber at the edge of each pool), and in the dark `glare` (a halo). Lamps past the 8-light limit are left out, and the notes say so.

The result is typed against penumbra-light's `SceneOptions` and `LightInput`, and the tests resolve every light with the engine's own defaults.
