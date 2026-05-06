import type { HeadersInit_ } from "./types.js";

/**
 * Canonical header map: lowercase name → value. Value is either a string
 * (set) or a sentinel for "explicitly deleted". Arrays of values are joined
 * with ", " at serialization time (HTTP list syntax).
 */
type InternalHeaders = Map<string, string | Deleted>;
const DELETED: Deleted = { deleted: true };
type Deleted = { deleted: true };

function isDeleted(v: string | Deleted): v is Deleted {
  return typeof v === "object" && v !== null && (v as Deleted).deleted === true;
}

function serializeValue(value: string | string[]): string {
  return Array.isArray(value) ? value.join(", ") : value;
}

function applyInit(map: InternalHeaders, init: HeadersInit_ | undefined): void {
  if (init === undefined) return;

  if (init instanceof Headers) {
    init.forEach((value, key) => {
      map.set(key.toLowerCase(), value);
    });
    return;
  }

  if (Array.isArray(init)) {
    for (const pair of init) {
      if (!Array.isArray(pair) || pair.length !== 2) continue;
      const [rawKey, rawValue] = pair;
      if (typeof rawKey !== "string") continue;
      const key = rawKey.toLowerCase();
      map.set(key, rawValue);
    }
    return;
  }

  for (const key of Object.keys(init)) {
    const value = (init as Record<string, string | string[] | undefined>)[key];
    const canonical = key.toLowerCase();
    if (value === undefined) {
      map.set(canonical, DELETED);
      continue;
    }
    map.set(canonical, serializeValue(value));
  }
}

/**
 * Merge headers in the documented order (§5.3):
 *   1. defaults (`Accept`, auto `Content-Type` injected by caller)
 *   2. instance
 *   3. per-request
 *
 * Returns a platform `Headers` instance with deletions applied.
 */
export function mergeHeaders(
  defaults: HeadersInit_ | undefined,
  instance: HeadersInit_ | undefined,
  request: HeadersInit_ | undefined
): Headers {
  const map: InternalHeaders = new Map();
  applyInit(map, defaults);
  applyInit(map, instance);
  applyInit(map, request);

  const out = new Headers();
  for (const [key, value] of map) {
    if (isDeleted(value)) continue;
    out.set(key, value);
  }
  return out;
}

/** True if at least one headers source explicitly sets `name` (case-insensitive). */
export function hasHeader(
  name: string,
  ...sources: Array<HeadersInit_ | undefined>
): boolean {
  const canonical = name.toLowerCase();
  for (const src of sources) {
    if (src === undefined) continue;
    if (src instanceof Headers) {
      if (src.has(canonical)) return true;
      continue;
    }
    if (Array.isArray(src)) {
      for (const pair of src) {
        if (Array.isArray(pair) && pair[0]?.toLowerCase() === canonical) return true;
      }
      continue;
    }
    for (const k of Object.keys(src)) {
      if (k.toLowerCase() === canonical) {
        const v = (src as Record<string, unknown>)[k];
        if (v !== undefined) return true;
      }
    }
  }
  return false;
}
