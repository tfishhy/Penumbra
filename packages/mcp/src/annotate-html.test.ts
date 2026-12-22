import { describe, expect, it } from "vitest";
import { lintHtml } from "../../core/src/design-lint.ts";
import { annotateHtml, summarize } from "./annotate-html.ts";

const PAGE = `<header><nav>Menu</nav></header>
<main>
  <div class="card">
    <h3 class="card-title">Plan</h3>
    <div class="card-body"><p>Text</p></div>
    <button>Buy</button>
  </div>
  <dialog open><p>Sure?</p><button data-material="gloss">OK</button></dialog>
  <div class="panel" data-depth="2"><div class="card">Inner</div></div>
</main>`;

describe("annotateHtml", () => {
  const r = annotateHtml(PAGE);
  const by = (needle: string) => r.annotations.filter((a) => a.element.includes(needle));

  it("gives heights by role, relative to the nearest lit ancestor", () => {
    expect(by("<header>")[0]?.depth).toBe(2);
    // nav sits inside header: the same role, so it is part of it, not another level.
    expect(by("<nav>")).toEqual([]);
    expect(by('class="card"')[0]).toMatchObject({ depth: 8, absolute: 8 });
    const buttons = by("<button>");
    expect(buttons[0]).toMatchObject({ depth: 4, absolute: 12, hover: 10, press: 1 });
    expect(buttons[0]?.why).toMatch(/relative to <div class="card"> at 8/);
  });

  it("marks dialogs 24 and frosted, and keeps an author's material", () => {
    expect(by("<dialog>")[0]).toMatchObject({ depth: 24, material: "frosted" });
    expect(r.html).toContain('<dialog open data-depth="24" data-material="frosted">');
    expect(r.html).toContain('<button data-material="gloss" data-depth="4"');
    expect(r.html).not.toMatch(/data-material="gloss"[^>]*data-material/);
  });

  it("cuts fields in when asked, and only what is typed or chosen in", () => {
    const form = `<div class="card"><input placeholder="Name"><input type="checkbox"><select></select><textarea></textarea><input type="submit" value="Go"></div>`;
    expect(annotateHtml(form).html).toContain('<input placeholder="Name">');
    const cut = annotateHtml(form, { fields: true });
    expect(cut.html.match(/data-depth="-4"/g)).toHaveLength(3);
    expect(cut.html).toContain('<input type="checkbox">');
    expect(cut.html).toMatch(/type="submit" value="Go" data-depth="4"/);
    expect(summarize(cut)).toMatch(/a form field.*cut into it/);
    expect(lintHtml(cut.html).filter((f) => f.severity !== "info")).toEqual([]);
    // Heights of one's own may be below 0 as well.
    expect(annotateHtml("<div class='tray'></div>", { depth: { ".tray": -6 } }).html).toContain(
      'data-depth="-6"',
    );
  });

  it("leaves text, a card's parts and existing depth alone", () => {
    expect(by("<h3")).toEqual([]);
    expect(by("card-body")).toEqual([]);
    expect(r.html).toContain('<div class="panel" data-depth="2">');
    expect(r.kept).toBe(1);
    // The inner card is relative to the 2 px panel.
    expect(by('class="card"')[1]).toMatchObject({ depth: 8, absolute: 10 });
  });

  it("changes nothing but the start tags it marks", () => {
    const stripped = r.html.replace(/ data-[a-z-]+="[^"]*"/g, "");
    expect(stripped).toBe(PAGE.replace(/ data-[a-z-]+="[^"]*"/g, ""));
  });

  it("produces markup lint_depth has no errors or warnings for", () => {
    const serious = lintHtml(r.html).filter((f) => f.severity !== "info");
    expect(serious).toEqual([]);
  });

  it("caps the stack at 64 px above the page", () => {
    const deep = annotateHtml(`<div data-depth="60"><dialog open>x</dialog></div>`);
    expect(deep.annotations[0]).toMatchObject({ depth: 4, absolute: 64 });
    expect(deep.annotations[0]?.why).toMatch(/lowered/);
  });

  it("takes the caller's heights, and names selectors it can't evaluate", () => {
    const own = annotateHtml(`<section class="hero"><b>x</b></section>`, {
      depth: { ".hero": 6, "section > b": 2 },
    });
    expect(own.html).toBe(`<section class="hero" data-depth="6"><b>x</b></section>`);
    expect(own.skipped).toEqual(["section > b"]);
    expect(summarize(own)).toMatch(/Skipped selectors.*section > b/);
  });

  it("can leave materials and hover/press out", () => {
    const plain = annotateHtml(`<dialog><button>x</button></dialog>`, {
      materials: false,
      interactive: false,
    });
    expect(plain.html).toBe(`<dialog data-depth="24"><button data-depth="4">x</button></dialog>`);
  });

  it("summarises what it did", () => {
    expect(summarize(r)).toMatch(/^Annotated \d+ elements:/);
    expect(summarize(annotateHtml("<p>hi</p>"))).toMatch(/Nothing to annotate/);
  });
});
