import { describe, expect, it } from "vitest";
import { composeSignal } from "../src/timeout.js";

describe("composeSignal", () => {
  it("edge case #19: timeout 0 produces no signal", () => {
    const out = composeSignal(0, undefined, undefined);
    expect(out.signal).toBeUndefined();
    expect(out.timeoutSignal).toBeUndefined();
    expect(out.timeoutMs).toBe(0);
  });

  it("timeout > 0 yields a timeoutSignal", () => {
    const out = composeSignal(10_000, undefined, undefined);
    expect(out.signal).toBeDefined();
    expect(out.timeoutSignal).toBeDefined();
  });

  it("combines multiple signals via AbortSignal.any", () => {
    const user = new AbortController().signal;
    const instance = new AbortController().signal;
    const out = composeSignal(1000, instance, user);
    expect(out.signal).toBeDefined();
    // any-composed signal is a distinct object from the inputs
    expect(out.signal).not.toBe(user);
    expect(out.signal).not.toBe(instance);
  });

  it("returns a single signal directly when exactly one source", () => {
    const user = new AbortController().signal;
    const out = composeSignal(0, undefined, user);
    expect(out.signal).toBe(user);
  });

  it("timeout fires TimeoutError-origin signal", async () => {
    const out = composeSignal(1, undefined, undefined);
    await new Promise((r) => setTimeout(r, 10));
    expect(out.timeoutSignal?.aborted).toBe(true);
  });
});
