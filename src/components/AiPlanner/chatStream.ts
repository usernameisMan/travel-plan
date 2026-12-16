/**
 * Reads the chat's server-sent events and passes each one to `onEvent`.
 * `onActivity` runs for every chunk, including the heartbeat comments that carry no event.
 * Resolves to false when the connection closed before the server said it was done.
 */
export async function readChatStream(
  body: ReadableStream<Uint8Array>,
  onEvent: (event: any) => void,
  onActivity: () => void
): Promise<boolean> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) return false;
    onActivity();

    buffer += decoder.decode(value, { stream: true });
    const blocks = buffer.split("\n\n");
    buffer = blocks.pop() ?? "";

    for (const block of blocks) {
      const line = block.trim();
      if (!line.startsWith("data: ")) continue;
      let event: any;
      try {
        event = JSON.parse(line.slice(6));
      } catch {
        continue;
      }
      if (event.type === "done") return true;
      onEvent(event);
    }
  }
}
