import { describe, expect, it } from "vitest";
import { createResponsePromise } from "../src/response-promise.js";

describe("createResponsePromise", () => {
  it("edge case #27: .json() then .text() both succeed (body cached)", async () => {
    const rp = createResponsePromise<{ a: number }>(() =>
      Promise.resolve(
        new Response(JSON.stringify({ a: 1 }), {
          status: 200,
          headers: { "content-type": "application/json" }
        })
      )
    );
    expect(await rp.json()).toEqual({ a: 1 });
    expect(await rp.text()).toBe('{"a":1}');
  });

  it("edge case #23/24: 204 response .json() resolves to undefined", async () => {
    const rp = createResponsePromise(() => Promise.resolve(new Response(null, { status: 204 })));
    expect(await rp.json()).toBeUndefined();
  });

  it("205 response .json() resolves to undefined", async () => {
    const rp = createResponsePromise(() => Promise.resolve(new Response(null, { status: 205 })));
    expect(await rp.json()).toBeUndefined();
  });

  it("edge case #25: non-JSON body rejects with raw SyntaxError on .json()", async () => {
    const rp = createResponsePromise(() =>
      Promise.resolve(new Response("<html>", { status: 200 }))
    );
    await expect(rp.json()).rejects.toBeInstanceOf(SyntaxError);
  });

  it("edge case #28: .json() then await yields Response with bodyUsed true", async () => {
    const rp = createResponsePromise<{ a: number }>(() =>
      Promise.resolve(
        new Response(JSON.stringify({ a: 2 }), {
          status: 200,
          headers: { "content-type": "application/json" }
        })
      )
    );
    await rp.json();
    const res = await rp;
    expect(res.bodyUsed).toBe(true);
  });

  it("edge case #26: awaiting first then reading body works for streaming", async () => {
    const rp = createResponsePromise(() =>
      Promise.resolve(new Response("hello-stream", { status: 200 }))
    );
    const res = await rp;
    const text = await res.text();
    expect(text).toBe("hello-stream");
  });

  it(".blob() uses content-type header", async () => {
    const rp = createResponsePromise(() =>
      Promise.resolve(
        new Response("x", { status: 200, headers: { "content-type": "image/png" } })
      )
    );
    const b = await rp.blob();
    expect(b.type).toBe("image/png");
  });

  it(".arrayBuffer() returns a copy", async () => {
    const rp = createResponsePromise(() =>
      Promise.resolve(new Response(new Uint8Array([1, 2, 3]).buffer, { status: 200 }))
    );
    const a = await rp.arrayBuffer();
    const b = await rp.arrayBuffer();
    expect(a).not.toBe(b);
    expect(Array.from(new Uint8Array(a))).toEqual([1, 2, 3]);
  });

  it(".formData() parses urlencoded body", async () => {
    const rp = createResponsePromise(() =>
      Promise.resolve(
        new Response("a=1&b=2", {
          status: 200,
          headers: { "content-type": "application/x-www-form-urlencoded" }
        })
      )
    );
    const fd = await rp.formData();
    expect(fd.get("a")).toBe("1");
    expect(fd.get("b")).toBe("2");
  });
});
