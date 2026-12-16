// Luca Bravo, Lago di Braies, Unsplash License.
// https://unsplash.com/photos/brown-house-near-body-of-water-zAjdgNXsMeg
const lake = new URL("./alpine.webp", import.meta.url).href;

export const alpineHTML = `
<style>
  * { box-sizing:border-box; margin:0 }
  body { overflow:hidden }
  .stage { width:760px; height:480px; position:relative; overflow:hidden; padding:0 38px;
    background:#ebeee4; color:#173b34; font: 15px/1.5 "Segoe UI",sans-serif }
  header,footer,.brand,.row { display:flex; align-items:center; justify-content:space-between }
  header { height:76px; border-bottom:1px solid #163a322e }
  .brand { gap:9px; font:bold 23px Georgia,serif; letter-spacing:-1px }
  nav { font-size:13px; display:flex; gap:24px; align-items:center }
  nav span { border:1px solid #21443b66; padding:6px 16px; border-radius:24px }
  main { position:absolute; top:139px; left:38px; width:242px }
  small { font: 600 11px/1.4 "Segoe UI",sans-serif; letter-spacing:.15em; text-transform:uppercase }
  h1 { margin:18px 0 15px; font:normal 62px/.93 Georgia,serif; letter-spacing:-3.5px }
  p { color:#3a554e; max-width:220px }
  .route { display:inline-flex; gap:24px; align-items:center; margin-top:26px; padding:11px 18px;
    background:#16473b; border-radius:32px; color:white; font-size:13px; font-weight:600 }
  figure { position:absolute; top:108px; right:38px; width:388px; height:330px;
    padding:9px; background:#fdfcf6; border-radius:4px }
  img { width:100%; height:277px; object-fit:cover; display:block; border-radius:2px }
  footer { height:36px; padding:0 5px; font:italic 14px Georgia,serif }
  footer span { font:11px monospace; letter-spacing:.06em }
  aside { position:absolute; right:30px; bottom:83px; background:#fcfdf6; border-radius:8px;
    padding:13px 16px 15px; width:184px; font-size:12px }
  aside b { font:normal 21px Georgia,serif }
  aside svg { display:block; margin:6px 0 0 }
</style>
<div class="stage">
  <header>
    <div class="brand"><svg width="31" height="25" viewBox="0 0 31 25" fill="#16473b"><path d="M0 23 12 2l3 6-8 15zm10 0L21 4l10 19h-6l-4-8-5 8z"/></svg> Wayfare</div>
    <nav>Field guides &nbsp; &nbsp; Journal <span>Saved routes</span></nav>
  </header>
  <main>
    <small>Dolomites &nbsp; / &nbsp; Italy</small>
    <h1>Lago di<br>Braies</h1>
    <p>A lakeside trail through pine woods beneath the peaks of the Italian Alps.</p>
    <div class="route" data-depth="4" data-material="matte">Explore route <span>&#8599;</span></div>
  </main>
  <figure data-depth="10" data-material="paper">
    <img src="${lake}" alt="Boathouse on Lago di Braies" width="370" height="277">
    <footer>South Tyrol <span>46°41′ N &nbsp; 12°05′ E</span></footer>
  </figure>
  <aside data-depth="23" data-material="gloss">
    <div class="row"><b>Lake loop</b><span>Easy</span></div>
    <svg width="152" height="35" viewBox="0 0 152 35" aria-hidden="true">
      <path d="M0 26 12 24 22 18 29 19 42 10 50 14 57 12 71 20 82 18 98 5 109 13 114 11 135 23 152 26V32H0Z" fill="#d8e8d8"/>
      <path d="M0 26 12 24 22 18 29 19 42 10 50 14 57 12 71 20 82 18 98 5 109 13 114 11 135 23 152 26" fill="none" stroke="#236657" stroke-width="1.6"/>
    </svg>
    <div class="row"><span>3.6 km</span><span>1 h 15 min</span></div>
  </aside>
</div>`;
