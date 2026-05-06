import { describe, expect, it, vi } from "vitest";
import { createFetchy, HttpError, NetworkError } from "../src/index.js";
import { withRetry } from "../src/retry/index.js";
import { computeBackoff, parseRetryAfter } from "../src/retry/backoff.js";
import { mockFetch } from "./fixtures/mock-fetch.js";

describe("computeBackoff", () => {
  it("fixed strategy returns initial delay", () => {
    const d = computeBackoff({
      attempt: 3,
      initialDelay: 200,
      maxDelay: 10_000,
      jitter: 0,
      strategy: "fixed"
    });
    expect(d).toBe(200);
  });

  it("exponential doubles per attempt and caps at maxDelay", () => {
    const a1 = computeBackoff({
      attempt: 1,
      initialDelay: 100,
      maxDelay: 10_000,
      jitter: 0,
      strategy: "exponential"
    });
    const a4 = computeBackoff({
      attempt: 4,
      initialDelay: 100,
      maxDelay: 500,
      jitter: 0,
      strategy: "exponential"
    });
    expect(a1).toBe(100);
    expect(a4).toBe(500);
  });

  it("function strategy", () => {
    const d = computeBackoff({
      attempt: 2,
      initialDelay: 100,
      maxDelay: 10_000,
      jitter: 0,
      strategy: (n) => n * 77
    });
    expect(d).toBe(154);
  });

  it("jitter multiplies base and random", () => {
    const d = computeBackoff({
      attempt: 1,
      initialDelay: 100,
      maxDelay: 10_000,
      jitter: 0.5,
      strategy: "fixed",
      random: () => 1
    });
    expect(d).toBe(150);
  });
});

describe("parseRetryAfter", () => {
  it("numeric seconds", () => {
    expect(parseRetryAfter("5")).toBe(5000);
  });
  it("HTTP-date", () => {
    const future = new Date(Date.now() + 10_000).toUTCString();
    const ms = parseRetryAfter(future);
    expect(ms).toBeGreaterThan(8_000);
    expect(ms).toBeLessThanOrEqual(10_000);
  });
  it("null → undefined", () => {
    expect(parseRetryAfter(null)).toBeUndefined();
  });
  it("garbage → undefined", () => {
    expect(parseRetryAfter("not-a-date")).toBeUndefined();
  });
});

describe("withRetry", () => {
  it("retries on a 500 then succeeds", async () => {
    let count = 0;
    const fetcher = mockFetch(() => {
      count += 1;
      if (count < 3) return new Response("err", { status: 500 });
      return new Response("ok", { status: 200 });
    });
    const api = createFetchy({ baseUrl: "https://x/", fetch: fetcher });
    const sleep = vi.fn(() => Promise.resolve());
    const retried = withRetry(api, { attempts: 3, sleep, random: () => 0 });
    expect(await retried.get("/y").text()).toBe("ok");
    expect(count).toBe(3);
    expect(sleep).toHaveBeenCalledTimes(2);
  });

  it("does NOT retry on AbortError", async () => {
    const ac = new AbortController();
    ac.abort();
    const fetcher = mockFetch(() => new Response("ok"));
    const api = createFetchy({ baseUrl: "https://x/", fetch: fetcher });
    const sleep = vi.fn(() => Promise.resolve());
    const retried = withRetry(api, {
      attempts: 5,
      sleep,
      random: () => 0,
      retryOnNetworkError: true,
      retryOnTimeout: true
    });
    await expect(retried.get("/y", { signal: ac.signal })).rejects.toMatchObject({
      name: "AbortError"
    });
    expect(sleep).not.toHaveBeenCalled();
  });

  it("retries on network error when enabled", async () => {
    let count = 0;
    const fetcher: typeof fetch = () => {
      count += 1;
      if (count < 2) return Promise.reject(new TypeError("dns"));
      return Promise.resolve(new Response("ok"));
    };
    const api = createFetchy({ baseUrl: "https://x/", fetch: fetcher });
    const retried = withRetry(api, {
      attempts: 2,
      sleep: () => Promise.resolve(),
      random: () => 0
    });
    expect(await retried.get("/y").text()).toBe("ok");
  });

  it("stops after max attempts and re-throws last error", async () => {
    const fetcher = mockFetch(() => new Response("err", { status: 502 }));
    const api = createFetchy({ baseUrl: "https://x/", fetch: fetcher });
    const retried = withRetry(api, {
      attempts: 3,
      sleep: () => Promise.resolve(),
      random: () => 0
    });
    await expect(retried.get("/y")).rejects.toBeInstanceOf(HttpError);
  });

  it("respects Retry-After seconds over computed backoff", async () => {
    let count = 0;
    const fetcher = mockFetch(() => {
      count += 1;
      if (count === 1) {
        return new Response("rate-limited", {
          status: 429,
          headers: { "retry-after": "2" }
        });
      }
      return new Response("ok");
    });
    const api = createFetchy({ baseUrl: "https://x/", fetch: fetcher });
    const onRetry = vi.fn();
    const retried = withRetry(api, {
      attempts: 3,
      sleep: () => Promise.resolve(),
      random: () => 0,
      onRetry
    });
    expect(await retried.get("/y").text()).toBe("ok");
    expect(onRetry).toHaveBeenCalledWith(
      expect.objectContaining({ attempt: 1, delayMs: 2000 })
    );
  });

  it("does not retry methods outside the allow-list", async () => {
    let count = 0;
    const fetcher = mockFetch(() => {
      count += 1;
      return new Response("err", { status: 500 });
    });
    const api = createFetchy({ baseUrl: "https://x/", fetch: fetcher });
    const retried = withRetry(api, {
      attempts: 3,
      sleep: () => Promise.resolve(),
      random: () => 0
    });
    await expect(retried.post("/y", { body: { a: 1 } })).rejects.toBeInstanceOf(HttpError);
    expect(count).toBe(1);
  });

  it("extend() preserves retry wrapper", async () => {
    let count = 0;
    const fetcher = mockFetch(() => {
      count += 1;
      if (count < 2) return new Response("x", { status: 500 });
      return new Response("ok");
    });
    const api = createFetchy({ baseUrl: "https://x/", fetch: fetcher });
    const retried = withRetry(api, {
      attempts: 3,
      sleep: () => Promise.resolve(),
      random: () => 0
    });
    const extended = retried.extend({ headers: { "x-req": "1" } });
    expect(await extended.get("/y").text()).toBe("ok");
  });

  it("does not retry on NetworkError when retryOnNetworkError is false", async () => {
    let count = 0;
    const fetcher: typeof fetch = () => {
      count += 1;
      return Promise.reject(new TypeError("dns"));
    };
    const api = createFetchy({ baseUrl: "https://x/", fetch: fetcher });
    const retried = withRetry(api, {
      attempts: 3,
      sleep: () => Promise.resolve(),
      random: () => 0,
      retryOnNetworkError: false
    });
    await expect(retried.get("/y")).rejects.toBeInstanceOf(NetworkError);
    expect(count).toBe(1);
  });
});
