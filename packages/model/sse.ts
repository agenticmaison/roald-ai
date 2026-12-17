// Server-sent events from OpenRouter's streaming chat completions.
// Lines starting with ":" are comments (OpenRouter sends
// ": OPENROUTER PROCESSING" to keep the connection open) and are skipped.
// Each event's data lines are joined; "[DONE]" ends the stream.

const TRAILING_CR = /\r$/;
const DONE = "[DONE]";

/** Splits text into events; feed it decoded text, get finished payloads back. */
export class SseParser {
  private buffer = "";
  private data: string[] = [];

  /** Adds text and returns the data payloads of every event it completes. */
  push(text: string): string[] {
    this.buffer += text;
    const payloads: string[] = [];
    let newline = this.buffer.indexOf("\n");
    while (newline !== -1) {
      const line = this.buffer.slice(0, newline).replace(TRAILING_CR, "");
      this.buffer = this.buffer.slice(newline + 1);
      newline = this.buffer.indexOf("\n");
      const payload = this.line(line);
      if (payload !== null) {
        payloads.push(payload);
      }
    }
    return payloads;
  }

  /** Flushes a last event that was not followed by a blank line. */
  end(): string[] {
    const rest = this.push("\n");
    const last = this.line("");
    return last === null ? rest : [...rest, last];
  }

  private line(line: string): string | null {
    if (line === "") {
      if (this.data.length === 0) {
        return null;
      }
      const payload = this.data.join("\n");
      this.data = [];
      return payload;
    }
    if (line.startsWith("data:")) {
      this.data.push(line.slice(line.startsWith("data: ") ? 6 : 5));
    }
    // Comments (":") and other fields (event:, id:, retry:) are ignored.
    return null;
  }
}

/** Yields the `data` payload of each event, as text, until `[DONE]`. */
export async function* sseData(
  body: ReadableStream<Uint8Array>
): AsyncGenerator<string> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  const parser = new SseParser();
  try {
    while (true) {
      const { value, done } = await reader.read();
      const payloads = done
        ? parser.end()
        : parser.push(decoder.decode(value, { stream: true }));
      for (const payload of payloads) {
        if (payload === DONE) {
          return;
        }
        yield payload;
      }
      if (done) {
        return;
      }
    }
  } finally {
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}
