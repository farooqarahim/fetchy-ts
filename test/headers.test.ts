import { describe, expect, it } from "vitest";
import { hasHeader, mergeHeaders } from "../src/headers.js";

describe("mergeHeaders", () => {
  it("later source overrides earlier", () => {
    const out = mergeHeaders({ accept: "a" }, { accept: "b" }, { accept: "c" });
    expect(out.get("accept")).toBe("c");
  });

  it("is case-insensitive", () => {
    const out = mergeHeaders({ "Content-Type": "x" }, { "content-TYPE": "y" }, undefined);
    expect(out.get("content-type")).toBe("y");
    expect(out.get("CONTENT-TYPE")).toBe("y");
  });

  it("edge case #16: undefined deletes previously-set header", () => {
    const out = mergeHeaders({ "x-foo": "a" }, undefined, { "x-foo": undefined });
    expect(out.has("x-foo")).toBe(false);
  });

  it("edge case #17: array values join with ', '", () => {
    const out = mergeHeaders(undefined, undefined, { "x-foo": ["a", "b"] });
    expect(out.get("x-foo")).toBe("a, b");
  });

  it("accepts Headers instance as input", () => {
    const h = new Headers({ authorization: "Bearer t" });
    const out = mergeHeaders(undefined, h, undefined);
    expect(out.get("authorization")).toBe("Bearer t");
  });

  it("accepts array-of-pairs input", () => {
    const out = mergeHeaders(undefined, [["x-a", "1"]] as [string, string][], undefined);
    expect(out.get("x-a")).toBe("1");
  });
});

describe("hasHeader", () => {
  it("finds across mixed source types", () => {
    expect(hasHeader("content-type", { "Content-Type": "x" }, undefined)).toBe(true);
    expect(hasHeader("content-type", undefined, new Headers({ "content-type": "x" }))).toBe(true);
    expect(hasHeader("content-type", undefined, [["Content-Type", "x"]])).toBe(true);
    expect(hasHeader("content-type", { other: "x" })).toBe(false);
  });
});
