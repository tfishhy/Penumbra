import { describe, expect, it } from "vitest";
import { insertAttributes, lineOf, matches, parseHtml, parseSelector } from "./design-html.ts";

describe("parseHtml", () => {
  it("reads nesting, attributes and text", () => {
    const doc = parseHtml(
      `<div class="card" data-x='1'><h2>Title</h2><button disabled>Buy</button></div>`,
    );
    expect(doc.elements.map((e) => e.tag)).toEqual(["div", "h2", "button"]);
    const [card, h2, button] = doc.elements;
    expect(card?.attrs.get("class")).toBe("card");
    expect(card?.attrs.get("data-x")).toBe("1");
    expect(button?.attrs.get("disabled")).toBe("");
    expect(h2?.parent).toBe(card);
    expect(h2?.text).toBe("Title");
  });

  it("skips comments, doctypes and the insides of scripts and styles", () => {
    const doc = parseHtml(
      `<!doctype html><!-- <div> --><style>.a > div { }</style><script>if (a < b) "<p>"</script><p>x</p>`,
    );
    expect(doc.elements.map((e) => e.tag)).toEqual(["style", "script", "p"]);
  });

  it("handles void elements, self-closing tags and implied end tags", () => {
    const doc = parseHtml(`<ul><li>a<li><img src=x>b</ul><p>one<div>two</div><svg><path/></svg>`);
    const tags = doc.elements.map((e) => `${e.tag}<${e.parent?.tag ?? "-"}`);
    expect(tags).toEqual(["ul<-", "li<ul", "li<ul", "img<li", "p<-", "div<-", "svg<-", "path<svg"]);
  });

  it("splices attributes in without touching the rest", () => {
    const src = `<div  class="a" >\n  <img src="x" />\n</div>`;
    const doc = parseHtml(src);
    const [div, img] = doc.elements;
    if (!div || !img) throw new Error("parse");
    const out = insertAttributes(
      src,
      new Map([
        [div, ' data-depth="8"'],
        [img, ' data-depth="2"'],
      ]),
    );
    expect(out).toBe(`<div  class="a" data-depth="8" >\n  <img src="x" data-depth="2" />\n</div>`);
    expect(lineOf(src, img.start)).toBe(2);
  });
});

describe("selectors", () => {
  const el = parseHtml(`<a class="Btn primary" id="go" role="button" href="/">x</a>`).elements[0];
  if (!el) throw new Error("parse");
  const yes = (s: string) => {
    const p = parseSelector(s);
    if (!p) throw new Error(`unparsed ${s}`);
    return matches(el, p);
  };

  it("matches tags, classes, ids and attributes", () => {
    expect(yes("a")).toBe(true);
    expect(yes("div, a.primary#go")).toBe(true);
    expect(yes("[role='button']")).toBe(true);
    expect(yes("a[class*='btn' i]")).toBe(true);
    expect(yes("a[class*='btn']")).toBe(false);
    expect(yes("[href^='/']")).toBe(true);
    expect(yes("[class~=primary]")).toBe(true);
    expect(yes("button")).toBe(false);
  });

  it("refuses combinators and pseudo-classes rather than guess", () => {
    expect(parseSelector(".card > button")).toBeNull();
    expect(parseSelector("a:hover")).toBeNull();
    expect(parseSelector("main .card")).toBeNull();
  });
});
