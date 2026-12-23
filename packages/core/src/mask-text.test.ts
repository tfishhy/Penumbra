import { describe, expect, it } from "vitest";
import { casedAs, signsOf, wordsOf } from "./mask-text.ts";

describe("the letters of a word that casts a shadow", () => {
  it("are taken word by word", () => {
    expect(wordsOf("  Go  on\n")).toEqual([
      { text: "Go", start: 2 },
      { text: "on", start: 6 },
    ]);
  });
  it("are signs, not code units", () => {
    expect(signsOf("a👩‍👩‍👧é", 3)).toEqual([
      { text: "a", start: 3 },
      { text: "👩‍👩‍👧", start: 4 },
      { text: "é", start: 12 },
    ]);
  });
  it("have the case the page gives them", () => {
    expect(casedAs("straße", "uppercase", true)).toBe("STRASSE");
    expect(casedAs("iki", "uppercase", true, "tr")).toBe("İKİ");
    expect(casedAs("ABC", "lowercase", true)).toBe("abc");
    expect(casedAs("“quoted”", "capitalize", true)).toBe("“Quoted”");
    expect(casedAs("rest", "capitalize", false)).toBe("rest");
    expect(casedAs("as Is", "none", true)).toBe("as Is");
  });
});
