# Component libraries: where the light goes

A library's components take `data-depth` like any element: write it on the component, and it reaches the page. Three things differ.

1. **Many draw a shadow of their own.** Take it off on what you light, or there are two, and only one follows the light.
2. **Menus, selects, date pickers, dialogs, drawers and toasts need nothing.** They open at the end of `<body>`, and the engine lifts them over what they cover. Don't mark the component that opens them: it is often an invisible wrapper as large as the screen.
3. **What is on a dialog or in a drawer is yours to mark**, as on a card: its main button at `4`.

| Library | Card | Main button | Its own shadow |
|---|---|---|---|
| Material UI | `<Card elevation={0} data-depth="8">` | `<Button variant="contained" disableElevation data-depth="4">` | Cards and contained buttons have one unless told not to. `variant="outlined"` has none. |
| Ant Design | `<Card data-depth="8">` | `<Button type="primary" data-depth="4">` | Buttons have a faint one: `<ConfigProvider theme={{ components: { Button: { primaryShadow: "none", defaultShadow: "none" } } }}>`. |
| Mantine | `<Card withBorder data-depth="8">` | `<Button data-depth="4">` | None unless you ask: leave `shadow` out. |
| Radix Themes | `<Card data-depth="8">` | `<Button data-depth="4">` | None. |
| shadcn/ui, Headless UI | `<Card data-depth="8" className="shadow-none">` | `<Button data-depth="4" className="shadow-none">` | It is a class in your own files: take `shadow-*` out there. |
| Bootstrap | `<div class="card" data-depth="8">` | `<button class="btn btn-primary" data-depth="4">` | None, without the class `shadow`. |
| Shoelace, Material Web, Ionic | `<sl-card data-depth="8">` | `<md-filled-button data-depth="4">` | In the shadow root: `sl-card::part(base) { box-shadow: none }`, `--md-fab-container-elevation: 0`. |

**Controls.** A library's slider, switch and tabs are made of real elements, so they can be cut in and stand out, which a plain `<input type="range">` can't. Tried on Radix (the same parts as shadcn/ui's) and Material UI:

| | Radix | Material UI |
|---|---|---|
| Slider | `<Slider.Track data-depth="-5">`, `<Slider.Thumb data-depth="6" data-bevel="14">` | `<Slider slotProps={{ rail: { "data-depth": -5 }, thumb: { "data-depth": 6, "data-bevel": 14 } }}>`, and `"&::before": { boxShadow: "none" }` on its thumb |
| Switch | `<Switch.Root data-depth="-6">`, `<Switch.Thumb data-depth="9" data-bevel="13">` | `<Switch slotProps={{ track: { "data-depth": -6 }, thumb: { "data-depth": 3, "data-bevel": 13 } }}>`, and `boxShadow: "none"` on its thumb |
| Tabs, toggles | `<Tabs.List data-depth="-5">`, `<Tabs.Trigger data-depth={active ? 8 : undefined} data-bevel={5}>` | `<ToggleButtonGroup data-depth="-5">`, `<ToggleButton data-depth={active ? 8 : undefined} data-bevel={5}>` |
| Field | `data-depth="-4"` on the input | `<TextField variant="filled" slotProps={{ input: { disableUnderline: true, "data-depth": -4 } }}>` |
| Progress | `<Progress.Root data-depth="-6">` | `<LinearProgress data-depth="-5">` |

A thumb counts from what it is *in*. Radix's switch has it in the track, 6 px down, so it takes 9 to stand 3 out; Material UI's lies beside its track, and takes 3. The bevel is half its width, for a ball. Give the track an opaque colour darker than the card.

**In React,** put `<DepthProvider>` once round the app, beside the library's own provider, not inside a page or a dialog.

**A height of your own for a menu or a dialog** goes on its panel: `<Menu slotProps={{ paper: { "data-depth": 16 } }}>` in Material UI, `<DropdownMenu.Content data-depth="16">` in Radix.

**Leave one alone** with `data-unlit` on it, or on something it is in.

**What to do with it.** A library makes every page look like the library. The light is where this one can be its own: pick a direction first (`npx penumbra-light directions` lists them), keep the library's shapes, and change three things at most: the light, the page's colour, and one hero element with a material (`data-material="paper"`, `"glass"`). A Material page under a desk lamp no longer looks like every other one.
