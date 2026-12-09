# M6 — The site

**Exit criterion (brief §7):** a public URL a recruiter can open and immediately "get it".

"Get it" in the first five seconds means the first screen shows **the same UI with and without the engine**, and it responds to the pointer. Everything else (playground, docs, numbers) supports that moment.

## 1. Pages

| Path | What | Why |
|---|---|---|
| `/` | Landing page, lit by the engine. A hero card stack with a cursor light; a **Lights on / off** switch that swaps the engine for flat CSS on the same markup; a strip of materials; bounce light; the install snippet. | The demo is the site (brief §2.4). |
| `/playground/` | Editor on the left (HTML), live preview on the right, presets, **share link**. | Lets a visitor try `data-depth` without installing anything. |
| `/docs/` | The API reference (`docs/api.md`), rendered. | One source: the same file in the repo and on the site. |
| `/benchmarks/` | What is measured and how, the latest numbers, and a button to run the bench on your own GPU. | Shows the budgets are real. |
| `/bench/`, `/lab/` | The existing benchmark page and the dev pages (showcase, glow), kept as they are. | Links from the docs and README keep working. |

## 2. Framework: Astro

The brief allows SvelteKit or Astro. The site is static pages plus two interactive islands (the landing's switch, the playground), and one page is a Markdown file from the repo.

- **Astro** renders Markdown out of the box, ships zero JS by default, and runs on Vite 8 (Astro 7), the toolchain this repo already uses.
- **SvelteKit** would bring a component framework and a router the site doesn't need.

## 3. Editor: CodeMirror 6, not Monaco (deviation from the brief)

- **Size.** Monaco is ~2 MB+ of JS and needs its own web-worker setup; CodeMirror 6 with HTML/JS highlighting is ~150 KB gzip, loaded only on the playground.
- **Phones.** Monaco does not support mobile browsers. A recruiter opening a link on a phone is a real case.
- What Monaco would add (IntelliSense for TypeScript) matters little for a page whose content is HTML attributes.

## 4. Share links: in the URL, no backend (deviation from the brief)

The brief suggests Cloudflare D1/KV behind a Worker. Instead, the playground's HTML is compressed with the browser's built-in `CompressionStream("deflate-raw")` and stored in the URL hash (base64url).

- No server, no database, no abuse handling, no data to delete. Links never expire.
- A typical example (~1 KB of HTML) becomes ~500 characters, fine for a link. Very large documents would make long URLs; the playground warns past 8 KB.

## 5. Hosting

- **Now: GitHub Pages**, already deployed from `main`. The site moves to the root; the bench to `/bench/`; the dev pages to `/lab/`.
- **Cloudflare Pages** (brief): a workflow deploys `main` and every pull request (preview URLs, commented on the PR) with `wrangler pages deploy`. It needs `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` secrets from the owner, and skips with a notice until they exist. Same build output; nothing is Cloudflare-specific.

## 6. Without WebGPU

The site must still make sense in Firefox and older Safari. The CSS fallback runs, and a small note says what the visitor is missing and which browsers show the full engine. The landing's switch then compares the fallback with plain CSS (still a difference, smaller).

## 7. Tests

- Playwright e2e for the site: landing loads in `webgpu` mode and the switch changes pixels; a playground share link round-trips; the docs page renders the API tables; no console errors on any page.
- Screenshots for the README (landing, playground).
- Lighthouse-style checks stay manual for now; the page weight is reported in the commit.

## Open questions (defaults chosen)

- **Domain.** None yet; the brief's ".com" needs the owner to buy one. The site works at any path.
- **Analytics** (brief §9, WebGPU share): left out until there is a host with privacy-friendly analytics (Cloudflare Web Analytics has no cookies). Noted for M8.
