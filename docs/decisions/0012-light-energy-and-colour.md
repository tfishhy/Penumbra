# 0012 · How lights combine, and the colour of light and shadow

## Context

Until Phase 1 every light darkened independently and the darkenings
multiplied: k = Π (1 − sᵢ·(1 − vᵢ)). Two equal lights made a point that
both missed far darker than either light alone, and three lights pushed
overlaps toward black. Shadows were grey everywhere, coloured light only
tinted highlights, and on dark pages shadows vanished (nothing left to
darken). Roadmap items 1.9–1.12 and 1.15 ask for light that adds up and
has colour.

Constraint: the overlay can't read the page's pixels. It can only darken
(multiply), lighten (screen) or veil ("over") whatever is underneath.

## Options

1. **Keep multiplying, clamp the result.** One line, but overlaps still
   compound, and the clamp shows as a flat floor.
2. **Physical sum of irradiance.** Convert everything to linear light and
   add up. Correct in principle, but the page's colour already *is* the
   lit result, and we don't know the albedo, so absolute light levels have
   no anchor. It also halved contact shadows when tried (1.12).
3. **Shares of the page's light.** The page as it is = every light on. Each
   light owns a share *w = s/(1 − s)* of it, the page's own base light owns
   1, and a shadow removes the blocked share:
   k = 1 − Σ wᵢ(1 − vᵢ)(1 − Cᵢ) / (1 + Σ wᵢ).

## Decision

Option 3, with:
- *s* capped at 0.95, so one light can't claim all of the page's light;
- ambient occlusion kept as a multiply on top (it describes the surface's
  openness, not a light's share);
- a per-light `shadowColor` C. The light theme defaults to navy `#0a1226`,
  the dark theme to black. The CSS fallback uses the same colour in its
  `box-shadow`;
- `lift` on ambient lights: raised tops lighten by 0.12·(1 − e^(−z/16)),
  scaled by their opacity and their own shadow. On in the dark theme;
- a coloured-light veil (hue of the light, opacity ∝ saturation, capped at
  0.3), compiled in only when a light is coloured (`override HUE`);
- the page's background colour read from the DOM. It scales the colour layer
  so that coloured shadows are exact on any page, and it sets a shadow floor
  on dark pages so text in a shadow keeps its contrast;
- highlights through a soft knee (`rollOff`, knee 0.5) instead of clipping.

## Consequences

- One light looks exactly as before (k = 1 − s(1 − v)); several lights fill
  each other's shadows and never reach black (e2e: realism.spec).
- `strength` keeps its meaning: how dark that light's shadow is when alone.
- Cost: +6% GPU on the software renderer (318 → ~338 ms), from the extra
  per-light arithmetic. Accepted; the HUE and GLASS overrides keep the
  optional parts at zero cost when unused.
- The worker path doesn't yet upload the page colour (it uses white): a known
  follow-up.
