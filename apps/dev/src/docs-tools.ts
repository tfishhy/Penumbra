export {};

type Section = { href: string; title: string; heading: string; text: string };

function required<T extends HTMLElement>(selector: string) {
  const element = document.querySelector<T>(selector);
  if (!element) throw new Error(`Missing docs element: ${selector}`);
  return element;
}

const trigger = required<HTMLButtonElement>(".docs-search");
const panel = required<HTMLDialogElement>(".search-panel");
const input = required<HTMLInputElement>(".search-bar input");
const status = required<HTMLElement>(".search-panel [role=status]");
const results = required<HTMLElement>(".search-results");
let loading = false;
let sections: Section[] | undefined;

function renderResults() {
  if (!sections) return;
  const query = input.value.trim().toLowerCase();
  const terms = query.split(/\s+/);
  const matches = [];
  for (const section of sections) {
    const { title, heading, text, href } = section;
    const page = !href.includes("#");
    if (!query && !page) continue;
    const label = page ? title : heading;
    const name = label.toLowerCase();
    const body = text.toLowerCase();
    const all = `${title} ${heading} ${text}`.toLowerCase();
    if (!terms.every((term) => all.includes(term))) continue;
    const score = !query
      ? 0
      : name === query
        ? 4
        : name.startsWith(query)
          ? 3
          : name.includes(query)
            ? 2
            : terms.some((term) => name.includes(term))
              ? 1
              : 0;
    const start = Math.max(0, body.indexOf(terms[0] ?? "") - 38);
    matches.push({ section, label, score, start, page });
  }
  matches.sort((a, b) => b.score - a.score);
  results.replaceChildren();
  status.textContent = !query
    ? "Browse topics"
    : !matches.length
      ? "No matches. Try a shorter search."
      : `${matches.length} result${matches.length === 1 ? "" : "s"}`;
  for (const { section, label, start, page } of matches) {
    const link = document.createElement("a");
    link.href = section.href;
    link.textContent = page ? label : `${section.title} · ${label}`;
    if (query && section.text) {
      const excerpt = document.createElement("span");
      excerpt.textContent =
        (start ? "…" : "") +
        section.text.slice(start, start + 130) +
        (section.text.length > start + 130 ? "…" : "");
      link.append(excerpt);
    }
    link.addEventListener("click", () => panel.close());
    results.append(link);
  }
  results.scrollTop = 0;
}

async function openSearch() {
  panel.showModal();
  input.focus();
  input.select();
  if (sections || loading) return;
  loading = true;
  status.textContent = "Loading…";
  try {
    const response = await fetch("./search.json");
    if (!response.ok) throw new Error(response.statusText);
    sections = await response.json();
    renderResults();
  } catch {
    status.textContent = "Search unavailable. Reopen to retry or use the topic links.";
  } finally {
    loading = false;
  }
}

trigger.hidden = false;
trigger.addEventListener("click", openSearch);
panel.querySelector("button")?.addEventListener("click", () => panel.close());
input.addEventListener("input", renderResults);
document.addEventListener("keydown", (event) => {
  if (event.isComposing || event.altKey) return;
  const mod = event.metaKey || event.ctrlKey;
  if (mod ? event.key.toLowerCase() === "k" : event.key === "/" && !panel.open) {
    event.preventDefault();
    if (panel.open) input.select();
    else openSearch();
  }
});

// Keep native links for Tab, Enter, and opening results in another tab.
panel.addEventListener("keydown", (event) => {
  if (event.isComposing) return;
  const links = Array.from(results.querySelectorAll("a"));
  if (event.key === "Enter" && event.target === input) {
    event.preventDefault();
    links[0]?.click();
  }
  if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
  event.preventDefault();
  const current =
    document.activeElement instanceof HTMLAnchorElement
      ? links.indexOf(document.activeElement)
      : -1;
  const next =
    event.key === "ArrowDown" ? current + 1 : current < 0 ? links.length - 1 : current - 1;
  (links[next] ?? input).focus();
});

for (const code of document.querySelectorAll<HTMLElement>(".prose pre > code")) {
  const pre = code.parentElement;
  if (!pre) continue;
  const block = document.createElement("div");
  block.className = "code-block";
  const copy = document.createElement("button");
  copy.type = "button";
  copy.textContent = "Copy code";
  copy.setAttribute("aria-live", "polite");
  pre.before(block);
  block.append(copy, pre);
  let timer: number;
  copy.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(code.textContent ?? "");
      copy.textContent = "Copied!";
    } catch {
      window.getSelection()?.selectAllChildren(code);
      copy.textContent = "Selected · copy manually";
    }
    window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      copy.textContent = "Copy code";
    }, 2200);
  });
}
