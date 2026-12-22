/**
 * What `data-curl` says: how many px the corners of a sheet are up (to 63),
 * and which, a bit for each from the top left clockwise. "12" is all four,
 * "12 bottom" two, "12 bottom right" one.
 */
export function curlOf(curl: string): [px: number, corners: number] {
  const px = Math.round(Math.min(Number.parseFloat(curl) || 0, 63));
  let corners = 15;
  for (const [side, bits] of Object.entries({ top: 3, right: 6, bottom: 12, left: 9 }))
    if (new RegExp(`\\b${side}\\b`, "i").test(curl)) corners &= bits;
  return [Math.max(px, 0), corners || 15];
}

/** Past the middle of the shorter side no corner is up; nor this far from it, px. */
export const CURL_REACH = 140;

/** How much higher than the sheet its point (x, y) is, px from its middle (curlAt in tilt.wgsl). */
export function curlHeight(
  [px, corners]: readonly [number, number],
  halfW: number,
  halfH: number,
  x: number,
  y: number,
): number {
  const corner = y > 0 ? (x > 0 ? 2 : 3) : x > 0 ? 1 : 0;
  if (!((corners >> corner) & 1)) return 0;
  const off = halfW - Math.abs(x) + halfH - Math.abs(y);
  return px * Math.max(1 - off / Math.min(halfW, halfH, CURL_REACH), 0) ** 2;
}
