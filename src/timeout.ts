/**
 * Signal composition for timeout, instance signal, and per-request signal.
 * See §5.5.
 */

export interface ComposedSignal {
  /** The combined signal to pass to `fetch`, or `undefined` if nothing was set. */
  signal: AbortSignal | undefined;
  /** The timeout-origin signal (only set if timeoutMs > 0). Used for error normalization. */
  timeoutSignal: AbortSignal | undefined;
  /** The timeout value in ms (0 if none). */
  timeoutMs: number;
}

export function composeSignal(
  timeoutMs: number,
  instanceSignal: AbortSignal | undefined,
  requestSignal: AbortSignal | undefined
): ComposedSignal {
  const signals: AbortSignal[] = [];
  let timeoutSignal: AbortSignal | undefined;

  if (timeoutMs > 0) {
    timeoutSignal = AbortSignal.timeout(timeoutMs);
    signals.push(timeoutSignal);
  }
  if (instanceSignal) signals.push(instanceSignal);
  if (requestSignal) signals.push(requestSignal);

  if (signals.length === 0) {
    return { signal: undefined, timeoutSignal: undefined, timeoutMs };
  }
  if (signals.length === 1) {
    return { signal: signals[0], timeoutSignal, timeoutMs };
  }
  return { signal: AbortSignal.any(signals), timeoutSignal, timeoutMs };
}
