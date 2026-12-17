import { createLogger } from "./logger.js";

export const DEFAULT_HOST = "http://127.0.0.1:11434";

/**
 * Splits the user's config into:
 *  - settings this package handles itself (host, autoStart, autoPull, ...)
 *  - `chatDefaults`: everything else, which is passed straight to ollama.chat()
 */
export function parseConfig(config) {
  const {
    model,
    host = DEFAULT_HOST,
    client,
    autoStart = true,
    autoPull = true,
    startTimeoutMs = 15000,
    keepHistory = true,
    system,
    messages = [],
    debugLog,
    onPullProgress,
    stream = true,
    ...otherChatArguments
  } = config;

  if (typeof model !== "string" || model.trim() === "") {
    throw new TypeError('"model" is required, for example "gemma3:1b".');
  }

  return {
    model,
    host,
    client,
    autoStart,
    autoPull,
    startTimeoutMs,
    keepHistory,
    onPullProgress,
    log: createLogger(debugLog),
    seedMessages: buildSeedMessages(system, messages),
    chatDefaults: { ...otherChatArguments, stream },
  };
}

function buildSeedMessages(system, messages) {
  const systemMessages = system ? [{ role: "system", content: system }] : [];
  return [...systemMessages, ...messages];
}
