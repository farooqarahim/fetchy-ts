import { describe, it, expect } from "vitest";
import { FetchyError } from "../src/errors.js";
import { isAbsoluteUrl, mergeSearchParams, resolveUrl, toSearchParams } from "../src/url.js";

describe("isAbsoluteUrl", () => {
  it.each([
    ["https://x", true],
    ["HTTPS://X", true],
    ["http://x", true],
    ["ftp://x", true],
    ["/path", false],
    ["path", false]
  ])("%s → %s", (input, expected) => {
    expect(isAbsoluteUrl(input)).toBe(expected);
  });

  it("URL objects are absolute", () => {
    expect(isAbsoluteUrl(new URL("https://x/"))).toBe(true);
  });
});

describe("resolveUrl", () => {
  it("edge case #1: missing baseUrl + relative path throws INVALID_URL", () => {
    try {
      resolveUrl(undefined, "/users");
      throw new Error("should have thrown");
    } catch (err) {
      expect(err).toBeInstanceOf(FetchyError);
      expect((err as FetchyError).code).toBe("INVALID_URL");
    }
  });

  it("edge case #2: absolute path ignores baseUrl", () => {
    const u = resolveUrl("https://other.com", "https://real.com/u");
    expect(u.toString()).toBe("https://real.com/u");
  });

  it("edge case #3: trailing slash + leading slash collapse to one", () => {
    const u = resolveUrl("https://api.x.com/", "/users");
    expect(u.toString()).toBe("https://api.x.com/users");
  });

  it("edge case #4: no slashes → exactly one inserted", () => {
    const u = resolveUrl("https://api.x.com", "users");
    expect(u.toString()).toBe("https://api.x.com/users");
  });

  it("edge case #5: baseUrl with subpath + path", () => {
    const u = resolveUrl("https://x.com/v1", "/users");
    expect(u.toString()).toBe("https://x.com/v1/users");
  });

  it("edge case #6: URL object is absolute", () => {
    const u = resolveUrl("https://other/", new URL("https://real/u"));
    expect(u.toString()).toBe("https://real/u");
  });
});

describe("toSearchParams", () => {
  it("skips undefined (edge case #8) and null (edge case #9)", () => {
    const sp = toSearchParams({ a: undefined, b: null, c: "1" });
    expect(sp.get("a")).toBeNull();
    expect(sp.get("b")).toBeNull();
    expect(sp.get("c")).toBe("1");
  });

  it("edge case #10: NaN and Infinity throw INVALID_URL", () => {
    expect(() => toSearchParams({ n: Number.NaN })).toThrow(FetchyError);
    expect(() => toSearchParams({ n: Number.POSITIVE_INFINITY })).toThrow(FetchyError);
  });

  it("repeats arrays", () => {
    const sp = toSearchParams({ tag: ["a", "b"] });
    expect(sp.getAll("tag")).toEqual(["a", "b"]);
  });

  it("booleans serialize as 'true' / 'false'", () => {
    const sp = toSearchParams({ flag: true, other: false });
    expect(sp.get("flag")).toBe("true");
    expect(sp.get("other")).toBe("false");
  });

  it("accepts strings and URLSearchParams", () => {
    expect(toSearchParams("a=1").get("a")).toBe("1");
    expect(toSearchParams(new URLSearchParams("b=2")).get("b")).toBe("2");
  });

  it("rejects nested objects", () => {
    expect(() => toSearchParams({ n: { x: 1 } as unknown as string })).toThrow(FetchyError);
  });
});

describe("mergeSearchParams", () => {
  it("edge case #7: path query preserved and instance/request params appended", () => {
    const base = new URL("https://x/u?foo=1");
    const out = mergeSearchParams(base, { bar: 2 }, { baz: 3 });
    expect(out.searchParams.get("foo")).toBe("1");
    expect(out.searchParams.get("bar")).toBe("2");
    expect(out.searchParams.get("baz")).toBe("3");
  });

  it("returns original URL when nothing added", () => {
    const base = new URL("https://x/u");
    expect(mergeSearchParams(base, undefined, undefined)).toBe(base);
  });
});
