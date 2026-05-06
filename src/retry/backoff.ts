/**
 * Delay calculation for the retry module. Kept side-effect-free and
 * dependency-free so the retry bundle stays under 1 KB (§12.1).
 */

export interface BackoffInput {
  attempt: number;
  initialDelay: number;
  maxDelay: number;
  jitter: number;
  strategy: "fixed" | "exponential" | ((attempt: number) => number);
  random?: () => number;
}

export function computeBackoff(input: BackoffInput): number {
  const random = input.random ?? Math.random;
  let base: number;

  if (typeof input.strategy === "function") {
    base = input.strategy(input.attempt);
  } else if (input.strategy === "fixed") {
    base = input.initialDelay;
  } else {
    const exp = input.initialDelay * Math.pow(2, input.attempt - 1);
    base = Math.min(exp, input.maxDelay);
  }

  if (input.jitter > 0) {
    base = base * (1 + random() * input.jitter);
  }
  return Math.max(0, Math.floor(base));
}

/**
 * Parse a `Retry-After` header value. Accepts delta-seconds (integer) or
 * HTTP-date. Returns a millisecond delay or `undefined` if the header is
 * missing/invalid so callers can fall through to computed backoff.
 */
export function parseRetryAfter(headerValue: string | null, now: number = Date.now()): number | undefined {
  if (headerValue === null) return undefined;
  const trimmed = headerValue.trim();
  if (trimmed === "") return undefined;

  const asNumber = Number(trimmed);
  if (Number.isFinite(asNumber) && !Number.isNaN(asNumber)) {
    return Math.max(0, Math.floor(asNumber * 1000));
  }

  const parsed = Date.parse(trimmed);
  if (Number.isFinite(parsed)) {
    return Math.max(0, parsed - now);
  }
  return undefined;
}
