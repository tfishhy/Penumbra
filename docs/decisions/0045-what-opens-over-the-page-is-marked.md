# 0045 · What opens over the page is marked by the engine

## Context

The lighting is drawn over the whole page, and `z-index` means nothing to it: heights come from `data-depth` alone. A component library's menu, select, date picker, dialog or toast has none. Most are put at the end of `<body>` by the library, where whoever writes the page never sees them, so the edges and shadows of the cards beneath were drawn across them. Tried on Material UI, Ant Design, Mantine and Radix: every menu and every dialog.

## Options

1. Leave it to the page: ask for `data-depth` through each library's own way in (`slotProps`, `classNames`, a wrapper).
2. Cut a hole in the lighting where such an element is.
3. Give it a height, as the page would have.

## Decision

3. A page has dozens of these and a library's own (a tooltip in a table) can't always be reached, so 1 leaves most pages broken. A hole (2) looks like one: at night, or under a lamp, a menu would be the only thing at full brightness.

`popups.ts` marks what looks like something that opens: it appears after the scene does (or is at the end of `<body>` already, with the role of a dialog, a menu or a list), it is out of the flow and over the rest, it has a face, and there is something lit under or near it. Its height is 10 px over the highest it covers, 14 at least. `data-depth` of the page's own wins, and `data-unlit` leaves an element alone.

## Consequences

- Menus and dialogs of the four libraries are right with nothing to set up.
- They keep the library's `box-shadow` as well, a second and fainter shadow, as marked elements always have.
- It is a guess. A part of the page that is put in late, out of the flow, with a `z-index`, beside something lit is taken for a menu and gets a shadow.
- A header or a panel that was there from the start and left unlit stays so. Lighting those too made a phone redraw at every scrolled frame for a panel nobody had asked to light.
- Without WebGPU nothing is needed: shadows are the elements' own there, under what opens over them.
- The code is loaded after the first frame (`follow.ts`), and looks only at what changed.
