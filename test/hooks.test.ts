import { describe, expect, it, vi } from "vitest";
import { HttpError, type FetchyError } from "../src/errors.js";
import { mergeHooks, runAfterResponse, runBeforeRequest, runOnError } from "../src/hooks.js";

describe("mergeHooks", () => {
  it("concatenates hooks additively", () => {
    const a = vi.fn();
    const b = vi.fn();
    const merged = mergeHooks({ beforeRequest: [a] }, { beforeRequest: [b] });
    expect(merged.beforeRequest).toEqual([a, b]);
  });

  it("returns empty frozen bundle when no hooks supplied", () => {
    const merged = mergeHooks(undefined, undefined);
    expect(merged.beforeRequest).toHaveLength(0);
    expect(Object.isFrozen(merged)).toBe(true);
  });
});

describe("runBeforeRequest", () => {
  it("threads request through hooks; a returned Request replaces current", async () => {
    const initial = new Request("https://x/a");
    const swap = new Request("https://x/b");
    const seen: string[] = [];
    const h1 = async (r: Request) => {
      seen.push(r.url);
      return swap;
    };
    const h2 = async (r: Request) => {
      seen.push(r.url);
    };
    const result = await runBeforeRequest([h1, h2], initial);
    expect(result).toBe(swap);
    expect(seen[0]).toBe("https://x/a");
    expect(seen[1]).toBe("https://x/b");
  });
});

describe("runAfterResponse", () => {
  it("replaces response when hook returns one", async () => {
    const first = new Response("a");
    const second = new Response("b");
    const req = new Request("https://x/");
    const result = await runAfterResponse(
      [
        async () => second,
        async (_req, res) => {
          expect(await res.clone().text()).toBe("b");
        }
      ],
      req,
      first
    );
    expect(result).toBe(second);
  });
});

describe("runOnError", () => {
  it("runs all hooks and swallows hook throws", async () => {
    const req = new Request("https://x/");
    const res = new Response(null, { status: 500 });
    const err = new HttpError(req, res) as FetchyError;
    const first = vi.fn();
    const broken = vi.fn(() => {
      throw new Error("hook broke");
    });
    const last = vi.fn();
    await runOnError([first, broken, last], req, err);
    expect(first).toHaveBeenCalled();
    expect(last).toHaveBeenCalled();
  });
});
