// The sleeve is a sequence of offset, rotating ellipses printed in two inks.
const grooves = Array.from({ length: 156 }, (_, i) => {
  const t = i / 155;
  const a = t * Math.PI * 2;
  const x = 155 + 79 * Math.cos(a);
  const y = 155 + 87 * Math.sin(a);
  return `<ellipse cx="${x.toFixed(2)}" cy="${y.toFixed(2)}" rx="${(66 + 24 * Math.sin(a * 2)).toFixed(2)}" ry="32"
    transform="rotate(${(t * 540 - 30).toFixed(2)} ${x.toFixed(2)} ${y.toFixed(2)})"/>`;
}).join("");

const waveform = Array.from({ length: 82 }, (_, i) => {
  const envelope = 0.57 + 0.24 * Math.sin(i * 0.32) - 0.16 * Math.cos(i * 0.8);
  const height = 4 + Math.round(44 * envelope * (0.35 + 0.65 * Math.abs(Math.sin(12.91 * i ** 2))));
  return `<rect x="${i * 4}" y="${26 - height / 2}" width="2.5" height="${height}" rx="1.25" fill="${i < 32 ? "#3839cf" : "#aaaac0"}"/>`;
}).join("");

const icon = (paths: string, size = 22) =>
  `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${paths}</svg>`;

const skip = icon(
  '<path fill="currentColor" stroke="none" d="M4 5Q4 3 6 4L17 11Q18 12 17 13L6 20Q4 21 4 19Z"/><path stroke-width="3" d="M19 5V19"/>',
  26,
);

export const soundHTML = `
<style>
* { box-sizing:border-box }
html,body { margin:0; overflow:hidden }
.stage {
  position:relative; width:760px; height:480px; overflow:hidden;
  background:#e7e7f2; color:#191932; padding:0 34px;
  font:500 15px/1.25 "Segoe UI",Arial,sans-serif;
}
.stage svg { display:block; flex:none }
.stage header,.stage footer,.stage main,.stage .row,.stage .transport {
  display:flex; align-items:center; justify-content:space-between;
}
.stage header { height:68px; border-bottom:1px solid #cacadd }
.stage .brand { gap:8px; font:700 26px/1 Arial,sans-serif; letter-spacing:-1.6px }
.stage .context { position:absolute; left:50%; transform:translateX(-50%); font-weight:600 }
.stage .queue { gap:8px; font-size:14px }
.stage main { height:348px }
.stage .sleeve { width:300px; height:300px; background:#3331d0; border-radius:5px }
.stage .sleeve svg { border-radius:inherit }
.stage .deck { width:327px; margin-right:13px }
.stage h1 { position:static; font:600 46px/1.1 "Segoe UI",Arial,sans-serif; letter-spacing:-2.4px; margin:0 }
.stage .artist { margin:6px 0 28px; font-size:20px; color:#575773; letter-spacing:-.5px }
.stage .time { margin-top:5px; font-variant-numeric:tabular-nums; color:#575773; font-size:13px }
.stage .transport { margin:17px 4px 0 }
.stage .pause,.stage .save { display:grid; place-items:center; border-radius:50% }
.stage .pause { width:66px; height:66px; color:white; background:#3939cd }
.stage .save { width:40px; height:40px; background:#f6f6ff; color:#3939cd }
.stage footer { height:64px; border-top:1px solid #cacadd; font-size:14px }
.stage .next { gap:12px }
.stage .muted { color:#62627e }
.stage .volume { gap:14px }
.stage .rail { width:96px; height:4px; border-radius:4px; background:#bdbdd1 }
.stage .level { width:68px; height:4px; background:#30304d; border-radius:inherit; position:relative }
.stage .handle { position:absolute; right:-5px; top:-4px; width:12px; height:12px; background:#fff; border-radius:50% }
</style>
<div class="stage">
  <header>
    <div class="row brand">
      <svg width="36" height="30" viewBox="0 0 36 30" fill="none" stroke="#3939cd" stroke-width="3.4">
        <g transform="skewX(-21)"><ellipse cx="15" cy="15" rx="6" ry="12"/><ellipse cx="23.5" cy="15" rx="6" ry="12"/><ellipse cx="32" cy="15" rx="6" ry="12"/></g>
      </svg>Forma
    </div>
    <span class="context">Now playing</span>
    <div class="row queue">${icon('<path d="M3 6h18M3 12h11M3 18h9"/><path fill="currentColor" d="M17 12l5 3.5-5 3.5z"/>', 20)}Queue</div>
  </header>
  <main>
    <div class="sleeve" data-depth="15" data-material="paper">
      <svg width="300" height="300" viewBox="0 0 310 310" role="img" aria-label="Phase Index album sleeve">
        <defs>
          <linearGradient id="ink" x2=".8" y2="1">
            <stop stop-color="#140986"/><stop offset=".55" stop-color="#2931f4"/><stop offset="1" stop-color="#6650ed"/>
          </linearGradient>
          <filter id="grain"><feTurbulence type="fractalNoise" baseFrequency=".72" numOctaves="3" stitchTiles="stitch"/></filter>
        </defs>
        <rect width="310" height="310" fill="url(#ink)"/>
        <g transform="rotate(-32 155 155) scale(1.16) translate(-21 -21)" fill="#1612af" stroke="#e1c5ff" stroke-width="1.35">${grooves}</g>
        <rect width="310" height="310" filter="url(#grain)" opacity=".2"/>
        <g fill="#faf1ff" font-family="Arial,sans-serif">
          <text x="14" y="26" font-size="15" letter-spacing="-.6">Mira Vale</text>
          <text x="296" y="295" text-anchor="end" font-size="20" letter-spacing="-1">Phase Index</text>
          <g transform="translate(23 286)" stroke="#faf1ff" stroke-width="2"><path d="M-9 0H9M0-9V9M-6-6L6 6M-6 6L6-6"/></g>
        </g>
      </svg>
    </div>
    <section class="deck">
      <div class="row">
        <h1>Drift State</h1>
        <span class="save" data-depth="4" data-material="plastic">${icon('<path fill="currentColor" d="M12 21 3.6 12.6C-2 6.4 6 0 12 6.5 18 0 26 6.4 20.4 12.6Z"/>', 19)}</span>
      </div>
      <div class="artist">Mira Vale</div>
      <svg width="327" height="52" aria-hidden="true">${waveform}</svg>
      <div class="row time"><span>1:42</span><span>4:21</span></div>
      <div class="transport">
        ${icon('<path d="M3 6h2c6 0 7 12 13 12h3m-3-3 3 3-3 3M3 18h2q2 0 4-3M15 8q1-2 3-2h3m-3-3 3 3-3 3"/>')}
        <span style="transform:scaleX(-1)">${skip}</span>
        <span class="pause" data-depth="9" data-material="gloss">${icon('<path stroke-width="5" stroke-linecap="butt" d="M7.5 4v16m9-16v16"/>', 30)}</span>
        ${skip}
        ${icon('<path d="M3 11V9a3 3 0 0 1 3-3h14l-3-3m0 6 3-3M21 13v2a3 3 0 0 1-3 3H4l3-3m0 6-3-3"/>')}
      </div>
    </section>
  </main>
  <footer>
    <div class="row next"><span class="muted">Up next</span><strong>Slow Arc</strong><span class="muted">Mira Vale</span></div>
    <div class="row volume">
      ${icon('<path d="M3 9h4l5-4v14l-5-4H3zM16 9q3 3 0 6M19 6q6 6 0 12"/>', 20)}
      <div class="rail"><div class="level"><span class="handle" data-depth="3" data-material="plastic"></span></div></div>
    </div>
  </footer>
</div>`;
