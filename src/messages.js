/**
 * Converts what the user passes to chat() into a list of Ollama messages.
 * Accepts a string, a message object, or an array of either.
 */
export function toMessages(input) {
  if (typeof input === "string") {
    return [userMessage(input)];
  }
  if (Array.isArray(input) && input.length > 0) {
    return input.map(toMessage);
  }
  if (isMessageObject(input)) {
    return [input];
  }
  throw new TypeError("Input must be a string, a message object or a non-empty array of messages.");
}

function toMessage(item) {
  return typeof item === "string" ? userMessage(item) : item;
}

function userMessage(text) {
  if (text.trim() === "") {
    throw new TypeError("The message text must not be empty.");
  }
  return { role: "user", content: text };
}

function isMessageObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
