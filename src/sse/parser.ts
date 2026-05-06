/**
 * Zero-dependency SSE parser. Handles:
 *   - `\n`, `\r\n`, and `\r` line endings
 *   - comments (lines starting with `:`)
 *   - multiple `data:` fields per event (joined with `\n`)
 *   - `retry:` with non-integer / non-numeric values (ignored)
 *   - field-only lines (no colon)
 *   - optional leading space after the colon
 *
 * The parser is implemented as an async iterable so it composes with SSE
 * request pipelines without buffering the whole stream.
 */

export interface SseEvent {
  id?: string;
  event?: string;
  data: string;
  retry?: number;
}

export async function* parseSse(
  stream: ReadableStream<Uint8Array>
): AsyncIterable<SseEvent> {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      buffer = buffer.replace(/\r\n/g, "\n").replace(/\r/g, "\n");

      let boundary = buffer.indexOf("\n\n");
      while (boundary !== -1) {
        const raw = buffer.slice(0, boundary);
        buffer = buffer.slice(boundary + 2);
        const event = parseEventBlock(raw);
        if (event) yield event;
        boundary = buffer.indexOf("\n\n");
      }
    }
    // Flush decoder tail and emit any remaining trailing event.
    buffer += decoder.decode();
    if (buffer.length > 0) {
      const event = parseEventBlock(buffer);
      if (event) yield event;
    }
  } finally {
    try {
      await reader.cancel();
    } catch {
      // Cancellation may fail if the stream already ended.
    }
    try {
      reader.releaseLock();
    } catch {
      // Lock may already be released if the stream ended cleanly.
    }
  }
}

export function parseEventBlock(raw: string): SseEvent | undefined {
  const lines = raw.split("\n");
  let id: string | undefined;
  let event: string | undefined;
  let retry: number | undefined;
  const dataLines: string[] = [];
  let sawData = false;

  for (const line of lines) {
    if (line === "") continue;
    if (line.startsWith(":")) continue; // comment
    const idx = line.indexOf(":");
    const field = idx === -1 ? line : line.slice(0, idx);
    let value = idx === -1 ? "" : line.slice(idx + 1);
    if (value.startsWith(" ")) value = value.slice(1);

    switch (field) {
      case "id":
        id = value;
        break;
      case "event":
        event = value;
        break;
      case "retry": {
        const n = Number(value);
        if (Number.isFinite(n) && Number.isInteger(n)) retry = n;
        break;
      }
      case "data":
        dataLines.push(value);
        sawData = true;
        break;
      default:
        break;
    }
  }

  if (!sawData && id === undefined && event === undefined && retry === undefined) {
    return undefined;
  }
  const out: SseEvent = { data: dataLines.join("\n") };
  if (id !== undefined) out.id = id;
  if (event !== undefined) out.event = event;
  if (retry !== undefined) out.retry = retry;
  return out;
}
