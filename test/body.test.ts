import { describe, expect, it } from "vitest";
import { classifyBody } from "../src/body.js";
import { FetchyError } from "../src/errors.js";

describe("classifyBody", () => {
  it("edge case #15: undefined and null → no body", () => {
    expect(classifyBody(undefined)).toEqual({ body: null });
    expect(classifyBody(null)).toEqual({ body: null });
  });

  it("edge case #13: raw string passes through without content-type", () => {
    expect(classifyBody("raw")).toEqual({ body: "raw" });
  });

  it("plain object → JSON + application/json default", () => {
    const result = classifyBody({ a: 1 });
    expect(result.body).toBe('{"a":1}');
    expect(result.contentType).toBe("application/json");
  });

  it("array → JSON + application/json default", () => {
    const result = classifyBody([1, 2, 3]);
    expect(result.body).toBe("[1,2,3]");
    expect(result.contentType).toBe("application/json");
  });

  it("edge case #11: Date (class instance) throws INVALID_BODY", () => {
    expect(() => classifyBody(new Date() as unknown as Record<string, unknown>)).toThrow(
      FetchyError
    );
  });

  it("rejects Map (class instance)", () => {
    expect(() =>
      classifyBody(new Map() as unknown as Record<string, unknown>)
    ).toThrow(FetchyError);
  });

  it("edge case #14: FormData passes through without content-type default", () => {
    const fd = new FormData();
    fd.append("a", "1");
    const out = classifyBody(fd);
    expect(out.body).toBe(fd);
    expect(out.contentType).toBeUndefined();
  });

  it("URLSearchParams passes through", () => {
    const sp = new URLSearchParams({ a: "1" });
    expect(classifyBody(sp)).toEqual({ body: sp });
  });

  it("ArrayBuffer passes through", () => {
    const ab = new ArrayBuffer(8);
    expect(classifyBody(ab)).toEqual({ body: ab });
  });

  it("Object.create(null) is treated as plain object", () => {
    const obj = Object.create(null) as Record<string, unknown>;
    obj.x = 1;
    const result = classifyBody(obj);
    expect(result.body).toBe('{"x":1}');
    expect(result.contentType).toBe("application/json");
  });

  it("Blob passes through (body)", () => {
    const blob = new Blob(["hello"], { type: "text/plain" });
    expect(classifyBody(blob)).toEqual({ body: blob });
  });
});
