/**
 * Collects the pieces of an assistant reply as they arrive.
 */
export class ReplyCollector {
  content = "";
  thinking = "";
  toolCalls = [];
  lastResponse = undefined;

  /** Adds one response from Ollama and returns just the new piece ("chunk"). */
  add(response) {
    const message = response.message ?? {};
    const chunk = {
      content: message.content ?? "",
      thinking: message.thinking ?? "",
      toolCalls: message.tool_calls ?? [],
    };

    this.content += chunk.content;
    this.thinking += chunk.thinking;
    this.toolCalls.push(...chunk.toolCalls);
    this.lastResponse = response;

    return chunk;
  }

  /** The message to store in the conversation history. */
  toAssistantMessage() {
    const message = { role: "assistant", content: this.content };
    if (this.thinking) message.thinking = this.thinking;
    if (this.toolCalls.length > 0) message.tool_calls = this.toolCalls;
    return message;
  }

  /** The object returned to the user by chat(). */
  toResult() {
    return {
      content: this.content,
      thinking: this.thinking,
      toolCalls: this.toolCalls,
      message: this.toAssistantMessage(),
      response: this.lastResponse,
    };
  }
}

/** True when a chunk carries something worth showing to the user. */
export function isNotEmpty(chunk) {
  return chunk.content !== "" || chunk.thinking !== "" || chunk.toolCalls.length > 0;
}
