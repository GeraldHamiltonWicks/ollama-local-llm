const LOG_PREFIX = "[ollama-local-llm]";

const doNothing = () => {};

/**
 * Turns the user's `debugLog` option into a log function.
 * If the user didn't pass a function, logging does nothing.
 */
export function createLogger(debugLog) {
  if (typeof debugLog !== "function") return doNothing;
  return (...args) => debugLog(LOG_PREFIX, ...args);
}
