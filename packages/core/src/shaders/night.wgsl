// Night's shading, loaded once a page sets night > 0: until then
// night-stub.wgsl stands in, and every use is behind `u.night > 0`.

// Explained with the other night constants in shadows.wgsl.
const NIGHT_FLOOR = 0.03;
const NIGHT_ADD = 0.25;

// A lamp's pool on the page: the inverse-square, cosine-weighted light of a
// point h above it, 1 straight below and falling as (1 + d²/h²)^(-3/2).
// `low`: the least that h counts as. An element's own light under it (a backlight)
// is a few px over the page: by that law it was gone 10 px from the edge, and the halo
// that is 60 px wide by day was hardly there by night, when it should show the most.
// Under a card the light goes back and forth between the two before it is out, and
// comes from all of the gap, so it reaches further than a bare lamp as low.
const BEHIND_LOW = 30.0;
fn nightPool(l: Light, p: vec2f, z: f32, lp: vec2f, low: f32) -> f32 {
  let h = max(l.geom.z - z, low);
  let d = p - lp;
  let q = 1.0 + dot(d, d) / (h * h);
  return 1.0 / (q * sqrt(q));
}

// Bounce from a lamp's pool (roadmap 10.5). At night the bright patch a
// lamp throws on the floor is itself a dim light: it lights the walls and
// ceiling, which light the rest of the room, so the dark corners of a real
// lamp-lit room are never as dark as the lamp alone would leave them, and
// they take the floor's colour. Traced, that is a second bounce through the
// whole room; here it is its smooth result. A pool of radius R0 (a lamp's
// height, or a spotlight's cone where it lands) gives the room around it
// BOUNCE_LIT × albedo / (1 + (d / R)²), R = BOUNCE_SPREAD × R0, d the
// distance from the pool's centre: broad, unshadowed (light from all
// around), in the page's colour (its albedo: a dark page bounces little)
// times the lamp's. Added to the lamps' light before the room's exposure,
// so it lifts only the dark: in the pool itself it is lost under the
// direct light.
// The patch throws back as much as there is of it: a lamp close over the page
// (or a backlight, a few px under its card) lights a small one, and the room gets
// little of that, h² / (h² + BOUNCE_LOW²) of it. Without this the bounce of a
// backlight 6 px up was a bright spot 15 px wide, in the middle of its card's face.
const BOUNCE_LOW = 30.0;
const BOUNCE_LIT = 0.07;
const BOUNCE_SPREAD = 2.5;
fn litBounce(l: Light, index: u32, p: vec2f) {
  let h = max(l.geom.z, 1.0);
  var centre = lightPos(l);
  var r0 = h;
  let spot = lightShapes[index].spot;
  if (SPOT && spot.z < 0.0) {
    // A spotlight's pool is where its axis meets the page, as wide as its
    // cone there (h / cos × sin: the outer half-angle's tangent × the slant).
    let down = max(-spot.z, 0.2);
    centre += spot.xy * (h / down);
    r0 = (h / down) * sqrt(max(1.0 - spot.w * spot.w, 0.0)) / max(spot.w, 0.2);
  }
  if (isBeam(index) && spot.y > 0.0) {
    // A beam's is the bright start of it, a quarter of its reach along.
    let along = lightShapes[index].bar.xy;
    r0 = 0.25 * spot.y;
    centre += normalize(vec2f(-along.y, along.x)) * r0;
  }
  let d = p - centre;
  let r = BOUNCE_SPREAD * r0;
  lamps += u.pageColor * (h * h / (h * h + BOUNCE_LOW * BOUNCE_LOW)) * (BOUNCE_LIT / (1.0 + dot(d, d) / (r * r))) * l.color.rgb * l.color.w;
}

// The room's brightness at night from the lamplight that reaches a point.
// It multiplies the page's encoded (sRGB) colour directly, which is darker
// than the same share of linear light: deliberately. The exposure curve
// acts as a photograph's tone curve, whose toe crushes the dim parts of a
// lamp-lit room to near-black; converting to linear light (× E^(1/2.2))
// was tried and turned every night scene a flat, foggy grey.
fn nightRoom(lamps: vec3f) -> vec3f {
  let room = NIGHT_FLOOR + (1.0 - NIGHT_FLOOR) * (1.0 - exp(-lamps * NIGHT_GAIN));
  return mix(vec3f(1.0), room, u.night);
}

// Night vision (the Purkinje shift): in dim light the eye's rods take over
// from its cones. Rods see no colour and are most sensitive to blue-green,
// so a dark room looks grey and faintly blue while a lamp's pool, bright
// enough for the cones, keeps its colour. Where the room is dark (its
// brightness `room` below NIGHT_SEEN.y, fully below .x), the page's colour
// under k is pulled toward its own luminance in NIGHT_BLUE, by up to
// NIGHT_VISION. As with tinted(), k is a per-channel multiplier, so the
// shift is made exact on the page's background colour P: the target colour
// is luma(P·k) × NIGHT_BLUE, and the multiplier that gives it is that / P.
// Other colours on the page (text, images) are shifted by the same
// multipliers: toward blue, a little less grey than the background.
const NIGHT_VISION = 0.45;
const NIGHT_SEEN = vec2f(0.05, 0.25);
const NIGHT_BLUE = vec3f(0.87, 1.0, 1.33); // luma 1
fn nightVision(k: vec3f, room: vec3f) -> vec3f {
  let luma = vec3f(0.2126, 0.7152, 0.0722);
  let s = u.night * NIGHT_VISION * (1.0 - smoothstep(NIGHT_SEEN.x, NIGHT_SEEN.y, dot(room, luma)));
  if (s <= 0.0) {
    return k;
  }
  let page = max(u.pageColor, vec3f(0.02));
  let seen = dot(page * k, luma) * NIGHT_BLUE;
  return mix(k, min(seen / page, vec3f(1.0)), s);
}

// How much slab `index`, whose colour is `own`, shines in that colour itself
// (data-light on an element of its light's colour: a lit sign, a lamp's shade), 0..1.
// What one sees of it is its own light, so the night doesn't dim it, as it doesn't
// what is emissive. A face in another colour is lit from above as any other.
const OWN_FULL = 1.2; // an element's light at full (elementLight in element-light.ts)
fn shinesItself(index: i32, own: vec3f) -> f32 {
  if (SHAPED && index >= 0) {
    for (var i = 0u; i < u.lightCount; i++) {
      let c = lights[i].color;
      if (lightOwner(i) == index && all(abs(c.rgb - own) < vec3f(0.1)) && lights[i].geom.z > slab(u32(index)).params.y) {
        return saturate(c.w / OWN_FULL);
      }
    }
  }
  return 0.0;
}

// The light and shade of a point at night, from the lamps' light there.
fn nightShade(kDay: vec3f, rest: vec3f, dark: f32, index: i32, own: vec3f) -> NightShade {
  // One shadow, not two. At night a light's shadow is already in `lamps`:
  // each light adds colour × E × vc there, so where it is blocked (vc = 0)
  // it adds nothing, and the spot keeps only what else reaches it (the
  // fill, other lamps, the bounce): the room with that one light off,
  // which is all a real shadow is. Multiplying the day shadows on top
  // (k_day × room, as before) counted the blocked light twice: a full
  // shadow of strength s came out (1 − s) × as bright as the room with
  // no lamp at all, so the floor beside a lamp-lit card was darker than
  // the corners the lamp never reached (half as bright at s = ½).
  //
  // The two models are blended by night n, as the room is: with
  // room = nightRoom(lamps) = (1 − n) + n·R (R the night room alone),
  //   k = (1 − n)·k_day + n·R = room − (1 − n)·(1 − k_day),
  // so the day share keeps its shadows and the night share takes its own,
  // each once. n = 1 leaves R alone; with no shadow (k_day = 1) this is
  // exactly the old room. Contact shadows, rims and glass (`rest`) are
  // surface effects, not a light's share, and still multiply.
  let room = nightRoom(lamps);
  // A Fresnel rim is the bright surroundings mirrored at a grazing angle
  // (by day, the sky or a lit ceiling). In a dark room the only bright
  // things are the lamps' light: the rim keeps the day's share (1 − n)
  // and, of the night's, as much as the lamps' light reaching here, on
  // the same curve as the room, 1 − exp(−E·NIGHT_GAIN), without the sky's
  // fill or the room's floor (they keep the dark readable; a dim, even
  // surround mirrored at a grazing angle is darker than the page). As a
  // constant it outlined glass in a light line ~5× the brightness of the
  // night page around it, far from any lamp (roadmap 16.3).
  let mirrored = 1.0 - exp(-(lamps - fill) * NIGHT_GAIN);
  let rim = 1.0 - u.night + u.night * max(mirrored.r, max(mirrored.g, mirrored.b));
  let lit = room - (1.0 - u.night) * (1.0 - kDay);
  let shines = u.night * shinesItself(index, own);
  let k = mix(nightVision(max(rest, vec3f(u.shadowFloor)) * lit, room), vec3f(1.0), shines);
  var glow = vec3f(0.0);
  if (dark > 0.0) {
    // The sky's fill isn't added: it keeps the dark readable (via k), it
    // isn't a light falling on the page. Nor is the default sun as it sets:
    // added, it was a grey veil, and a dark page grew lighter as its night
    // fell (#17120f: 23 by day, 44 at 0.55, 13 at 1).
    glow = (1.0 - exp(-(lamps - fill) * NIGHT_GAIN)) * (NIGHT_ADD * u.night * dark * (1.0 - shines));
  }
  lamps = vec3f(0.0);
  fill = vec3f(0.0);
  return NightShade(k, rim, glow);
}

// --- The lights' sums --------------------------------------------------------
//
// Of one shade(): litBounce() and nightLight() add to them, nightShade() uses
// them and sets them back, as an edge pixel is shaded twice.
var<private> lamps = vec3f(0.0); // Σ colour × intensity × pool × visibility
var<private> fill = vec3f(0.0); // the sky's share of lamps, and a setting sun's (not added on dark pages)
const NIGHT_SKY = 1.2; // how bright the sky's fill is

fn nightLight(l: Light, index: u32, p: vec2f, z: f32, lp: vec2f, reach: f32, thrown: f32, vc: vec3f) {
  if (lightKind(l) == KIND_POSITIONED) {
    var e = reach * nightPool(l, p, z, lp, select(1.0, BEHIND_LOW, lightOwner(index) >= 0));
    var warm = e;
    if (isBeam(index)) {
      e = 1.0; // vc has the beam's own fading
      warm = thrown;
    }
    lamps += warmFade(l.color.rgb, lightWarmth(l), warm) * (l.color.w * e) * vc;
  } else if (lightKind(l) == KIND_DIRECTIONAL) {
    // Moonlight (or a sun at night's edge): even light from one direction, its
    // colour × intensity, where nothing blocks it.
    let moon = l.color.rgb * l.color.w * vc;
    lamps += moon;
    fill += moon * l.geom.w; // a sun that sets: no light of the night's
  } else {
    // The sky's fill: light bounced around the room or from the sky, strength ×
    // what reaches past the contact shadows (vc). This is the developer's
    // control over how much detail the dark keeps. In its colour: a lamp-lit
    // room's fill is the lamps' own light bounced around, so it's warm.
    let sky = l.color.rgb * (l.params.y * NIGHT_SKY) * vc;
    lamps += sky;
    fill += sky;
  }
}
