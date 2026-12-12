# 0031 · Light on dark pages by day, a resting cursor at night, and room in the core

## Context

17.3's pass over every page in the dark theme ranked three problems: by day a spotlight's cone, a lamp's pool or the cursor didn't show on a dark page at all; night scenes lit only by the pointer were black until it moved (forever on touch screens); a screen-lit room looked greyed. And 17.4 left the core 0.17 KB under its 30 KB budget, which 18.2 spent.

## Options

1. **Light on a dark page by day:** (a) a stronger dim around the pool (nothing left to dim on a near-black page); (b) add the lamps' light where it lands, as night already does on dark pages, everywhere; (c) the same on the page only.
2. **A night lit only by the pointer:** (a) a raised floor for the room; (b) the cursor rests at the viewport's centre until the pointer arrives, scaled by night; (c) a new option for where it rests.
3. **The screen-lit room:** measure first.
4. **Room:** (a) trim features; (b) load more code on first use.

## Decision

1c, 2b, 3 (no change), 4b.
- By day on a dark page, DAY_ADD 0.08 (a third of the night's) × (1 − e^(−2E)) of the lamps' light (colour × intensity × pool × visibility, cone included), faded in by the page's darkness and out by night. Over raised tops it took muted labels below AA (3.99 vs 4.5); tops have the sky's lift, so the light goes on the page only.
- The cursor rests at the viewport's centre with strength × night until a pointer arrives; a follow-spot aims there. By day nothing rests. No new option, to stay in budget.
- Measured, the screen's light raises the heading's contrast (1.16 → 2.2:1); the room is dark by the scenario's choice. A guard test instead of a change.
- The GPU pass timer (only where timestamp queries exist) and light animation (flicker, pulse, moving patterns, dust) load on first use.

## Consequences

- Dark pages show positioned lights by day; light pages are unchanged.
- Night pages lit only by the pointer are readable at load and on touch screens (3.35:1 vs 1.15:1 in the flashlight scene).
- Animated lights hold still for the frame or two before their code arrives; GPU timings start a frame or two late.
- Core 29.33 KB gzip.
- Headless Chromium can send a real pointer move at (0, 0) during load; tests of "no pointer" send a pointerleave first.
