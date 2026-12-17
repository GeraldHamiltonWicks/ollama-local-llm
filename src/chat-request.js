/**
 * Builds the object sent to ollama.chat().
 * Per-call `overrides` win over the config `defaults`; `options` are merged key by key.
 */
export function buildChatRequest({ model, messages, defaults, overrides }) {
  return {
    ...defaults,
    ...overrides,
    model, // the model is fixed per instance, overrides can't change it
    messages,
    stream: overrides.stream ?? defaults.stream,
    options: mergeOptions(defaults.options, overrides.options),
  };
}

function mergeOptions(defaultOptions, overrideOptions) {
  if (!defaultOptions && !overrideOptions) return undefined;
  return { ...defaultOptions, ...overrideOptions };
}
