// The gallery: whole pages in frames, to be used and not only looked at.
// Each is a page of its own (sites/*.html, desk.html, notebook.html), so its
// links and buttons work as they do when it is opened by itself.

/** Its size in the gallery, wide and on a phone (where it has its own layout). */
const SIZES: Record<string, { wide: [number, number]; phone: [number, number] }> = {
  keel: { wide: [1280, 700], phone: [390, 780] },
  orchard: { wide: [1280, 720], phone: [390, 1086] },
  tandem: { wide: [1280, 740], phone: [390, 1094] },
  halyard: { wide: [1280, 710], phone: [390, 910] },
  moor: { wide: [1280, 740], phone: [390, 770] },
  daybook: { wide: [1280, 690], phone: [390, 620] },
  radio: { wide: [1000, 570], phone: [390, 720] },
  notebook: { wide: [1000, 640], phone: [390, 940] },
};
/** The pages as they are in their files, for the copy button. */
const SOURCES = import.meta.glob<string>(["../sites/*.html", "../desk.html", "../notebook.html"], {
  query: "?raw",
  import: "default",
});
/** A frame starts well over a screen before it is looked at, and is lit by then. */
const AHEAD = { rootMargin: "1400px" };

/** The page as something to paste: its fonts, its styles, its markup and one script. */
function copyOf(source: string) {
  const page = new DOMParser().parseFromString(source, "text/html");
  const font = page.querySelector('link[rel="stylesheet"]')?.outerHTML;
  // (Not the line that lets a test choose the renderer.)
  const own = [...page.querySelectorAll("script:not([type])")].find(
    (el) => !el.textContent?.includes("renderer"),
  )?.outerHTML;
  const parts = [
    font,
    page.querySelector("style")?.outerHTML,
    page.querySelector("penumbra-scene")?.outerHTML,
    own,
    `<script type="module">\n  import "penumbra-light/element";\n</script>`,
  ];
  // From the first column: they are indented in the file.
  return `${parts
    .filter(Boolean)
    .map((part) => part?.replace(/\n {4}/g, "\n"))
    .join("\n")}\n`;
}

function mount(fig: HTMLElement) {
  const viewport = fig.querySelector<HTMLElement>(".lg-viewport");
  const frame = fig.querySelector("iframe");
  const power = fig.querySelector<HTMLButtonElement>(".power");
  const copy = fig.querySelector<HTMLButtonElement>(".snippet");
  const result = fig.querySelector("output");
  const size = SIZES[fig.id];
  const src = frame?.dataset.src;
  if (!viewport || !frame || !power || !copy || !result || !size || !src) return;

  const phone = matchMedia("(max-width: 640px)");
  let own = 0; // how high the page is itself, once it is there
  const fit = () => {
    const [width, planned] = phone.matches ? size.phone : size.wide;
    const height = own || planned;
    frame.width = String(width);
    frame.height = String(height);
    viewport.style.aspectRatio = `${width}/${height}`;
    frame.style.transform = `scale(${viewport.clientWidth / width})`;
  };
  fit();
  new ResizeObserver(fit).observe(viewport);

  let lit = true;
  const tell = () => frame.contentWindow?.postMessage({ penumbraLit: lit }, location.origin);
  frame.addEventListener("load", () => {
    tell();
    const page = frame.contentDocument?.querySelector<HTMLElement>("main.page");
    if (!page) return;
    // (Its fonts change it, and a phone turned on its side.)
    new ResizeObserver(() => {
      own = page.offsetHeight;
      fit();
    }).observe(page);
  });
  power.addEventListener("click", () => {
    lit = !lit;
    power.setAttribute("aria-pressed", String(lit));
    power.textContent = lit ? "Lighting on" : "Lighting off";
    tell();
  });

  let timer = 0;
  copy.addEventListener("click", async () => {
    clearTimeout(timer);
    try {
      await navigator.clipboard.writeText(copyOf((await SOURCES[`../${src}`]?.()) ?? ""));
      result.textContent = "Page copied";
    } catch {
      result.textContent = "Copying isn't allowed here";
    }
    timer = window.setTimeout(() => {
      result.textContent = "";
    }, 2200);
  });

  const io = new IntersectionObserver(([entry]) => {
    if (!entry?.isIntersecting) return;
    frame.src = src;
    io.disconnect();
  }, AHEAD);
  io.observe(fig);
}

for (const fig of document.querySelectorAll<HTMLElement>(".lg-shot")) mount(fig);
