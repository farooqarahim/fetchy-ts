import type { SseEvent } from "../../src/sse/parser.js";

export interface SseFixture {
  name: string;
  raw: string;
  expected: SseEvent[];
}

export const sseFixtures: SseFixture[] = [
  {
    name: "single data event",
    raw: "data: hello\n\n",
    expected: [{ data: "hello" }]
  },
  {
    name: "two events",
    raw: "data: a\n\ndata: b\n\n",
    expected: [{ data: "a" }, { data: "b" }]
  },
  {
    name: "multi-line data joined by \\n",
    raw: "data: line1\ndata: line2\n\n",
    expected: [{ data: "line1\nline2" }]
  },
  {
    name: "event with id and event name",
    raw: "id: 42\nevent: chat\ndata: hi\n\n",
    expected: [{ id: "42", event: "chat", data: "hi" }]
  },
  {
    name: "retry integer respected",
    raw: "retry: 2500\ndata: x\n\n",
    expected: [{ data: "x", retry: 2500 }]
  },
  {
    name: "retry non-integer ignored",
    raw: "retry: nope\ndata: x\n\n",
    expected: [{ data: "x" }]
  },
  {
    name: "comment line ignored",
    raw: ": this is a comment\ndata: y\n\n",
    expected: [{ data: "y" }]
  },
  {
    name: "field-only line (no colon) does not crash",
    raw: "data\n\n",
    expected: [{ data: "" }]
  },
  {
    name: "CRLF line endings",
    raw: "data: win\r\n\r\n",
    expected: [{ data: "win" }]
  },
  {
    name: "mixed CR and LF",
    raw: "data: mix\r\rdata: second\n\n",
    expected: [{ data: "mix" }, { data: "second" }]
  },
  {
    name: "empty data",
    raw: "data:\n\n",
    expected: [{ data: "" }]
  },
  {
    name: "malformed retry followed by valid event",
    raw: "retry: 1.5\ndata: post-malform\n\n",
    expected: [{ data: "post-malform" }]
  }
];

export function streamOf(raw: string, chunkSize = Infinity): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  const bytes = encoder.encode(raw);
  if (!Number.isFinite(chunkSize) || chunkSize >= bytes.length) {
    return new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(bytes);
        controller.close();
      }
    });
  }
  return new ReadableStream<Uint8Array>({
    start(controller) {
      for (let i = 0; i < bytes.length; i += chunkSize) {
        controller.enqueue(bytes.slice(i, i + chunkSize));
      }
      controller.close();
    }
  });
}
