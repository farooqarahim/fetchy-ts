import type {
  AfterResponseHook,
  BeforeRequestHook,
  Hooks,
  OnErrorHook
} from "./types.js";
import type { FetchyError } from "./errors.js";

export interface NormalizedHooks {
  beforeRequest: readonly BeforeRequestHook[];
  afterResponse: readonly AfterResponseHook[];
  onError: readonly OnErrorHook[];
}

const EMPTY: NormalizedHooks = Object.freeze({
  beforeRequest: Object.freeze([]),
  afterResponse: Object.freeze([]),
  onError: Object.freeze([])
});

/**
 * Combine parent + child hook bundles additively, parent first (§5.9).
 * Returns a frozen bundle so runtime mutation cannot subvert ordering.
 */
export function mergeHooks(...sources: Array<Hooks | undefined>): NormalizedHooks {
  const before: BeforeRequestHook[] = [];
  const after: AfterResponseHook[] = [];
  const onErr: OnErrorHook[] = [];

  for (const src of sources) {
    if (!src) continue;
    if (src.beforeRequest) before.push(...src.beforeRequest);
    if (src.afterResponse) after.push(...src.afterResponse);
    if (src.onError) onErr.push(...src.onError);
  }

  if (before.length === 0 && after.length === 0 && onErr.length === 0) return EMPTY;

  return Object.freeze({
    beforeRequest: Object.freeze(before),
    afterResponse: Object.freeze(after),
    onError: Object.freeze(onErr)
  });
}

export async function runBeforeRequest(
  hooks: readonly BeforeRequestHook[],
  initial: Request
): Promise<Request> {
  let current = initial;
  for (const hook of hooks) {
    const next = await hook(current);
    if (next instanceof Request) current = next;
  }
  return current;
}

export async function runAfterResponse(
  hooks: readonly AfterResponseHook[],
  request: Request,
  initial: Response
): Promise<Response> {
  let current = initial;
  for (const hook of hooks) {
    const next = await hook(request, current);
    if (next instanceof Response) current = next;
  }
  return current;
}

export async function runOnError(
  hooks: readonly OnErrorHook[],
  request: Request,
  error: FetchyError
): Promise<void> {
  for (const hook of hooks) {
    try {
      await hook(request, error);
    } catch {
      // onError hooks cannot swallow errors, and they cannot fail the pipeline
      // further. Silently ignore to preserve the original error for re-throw.
    }
  }
}
