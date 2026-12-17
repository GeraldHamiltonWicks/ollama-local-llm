# ollama-local-llm

Use any local LLM served by [Ollama](https://ollama.com) from your Node.js project with one config object.

- Starts `ollama serve` for you if it isn't running (and stops it again if it started it)
- Downloads the model the first time you use it
- Streaming, conversation history, tool calling and thinking models
- Every argument of `ollama.chat()` can be set in the config
- Optional debug logging: pass `console.log`, or leave it out for silence
- TypeScript types included

## Requirements

- **Node.js 18+**
- **[Ollama](https://ollama.com/download) installed on your machine** and available on your `PATH`. This package does not bundle Ollama or any model.

## Install

```bash
npm install ollama-local-llm
```

## Quick start

```js
import { createLLM } from "ollama-local-llm";

const llm = createLLM({ model: "gemma3:1b" });

const { content } = await llm.chat("Why is the sky blue?");
console.log(content);

await llm.close(); // stops Ollama only if this package started it
```

The first call starts Ollama if needed and downloads the model if it isn't installed.
Call `await llm.init()` earlier if you want to do that at startup instead.

### Streaming

```js
await llm.chat("Tell me a short story", {
  onToken: (token) => process.stdout.write(token),
});

// or as an async iterator
for await (const chunk of llm.stream("Tell me a short story")) {
  process.stdout.write(chunk.content);
}
```

### Full example

```js
import { createLLM } from "ollama-local-llm";

const llm = createLLM({
  model: "gemma3:1b",
  system: "You are an AI assistant that answers clearly and concisely.",
  stream: true,
  options: { temperature: 0.7, top_k: 40 }, // forwarded to ollama.chat()
  keep_alive: "10m",                         // so is every other chat() argument
  debugLog: console.log,                     // omit for no output
});

await llm.chat("My name is Ana.");
const { content } = await llm.chat("What is my name?"); // history is remembered
```

## Configuration

`createLLM(config)` accepts the options below. **Any other key is forwarded to
[`ollama.chat()`](https://github.com/ollama/ollama-js#chat)** (`options`, `format`, `keep_alive`, `think`, `tools`, `logprobs`, ...).

| Option | Default | Description |
| --- | --- | --- |
| `model` | **required** | Ollama model name, e.g. `"gemma3:1b"`. |
| `stream` | `true` | Ask Ollama to stream the reply. `chat()` resolves with the full text either way. |
| `options` | – | Model options (`temperature`, `top_k`, `num_ctx`, ...). |
| `system` | – | System prompt, added as the first message. |
| `messages` | `[]` | Extra messages to seed the conversation with. |
| `keepHistory` | `true` | Remember the conversation between calls. `false` makes every call independent. |
| `debugLog` | – | A function such as `console.log`. When set, it receives useful information (server start, model check/download, request summary, timings, tokens/second, errors). When not set, nothing is logged. |
| `host` | `http://127.0.0.1:11434` | Ollama server URL. |
| `autoStart` | `true` | Run `ollama serve` if the server isn't reachable. Local hosts only. |
| `autoPull` | `true` | Download the model if it isn't installed. If `false`, a clear error is thrown instead. |
| `startTimeoutMs` | `15000` | How long to wait for a freshly started server. |
| `onPullProgress` | – | Called with each progress update while downloading a model. |
| `client` | – | Your own Ollama-compatible client (also handy for tests). Disables automatic server management. |
| `format`, `keep_alive`, `think`, `tools`, ... | – | Forwarded to `ollama.chat()`. |

`127.0.0.1` is used by default instead of `localhost` to avoid IPv6 resolution issues.

## API

### `llm.chat(input, callOptions?)` → `Promise<ChatResult>`

`input` is a string, a message object, or an array of messages.
`callOptions` can override any chat argument for that call (`options` are merged with the config's), plus `onToken(token, chunk)`.

Resolves with:

| Field | Description |
| --- | --- |
| `content` | The full reply text. |
| `thinking` | Reasoning text for models that support `think`, otherwise `""`. |
| `toolCalls` | Tool calls requested by the model. |
| `message` | The assistant message, as stored in history. |
| `response` | The last raw Ollama response (`done_reason`, `eval_count`, durations, ...). |

### `llm.stream(input, callOptions?)`

Async iterator of `{ content, thinking, toolCalls }` chunks. History is updated when it completes.

### Other methods

| Method | Description |
| --- | --- |
| `llm.init()` | Start Ollama and make sure the model is installed. Optional and idempotent. |
| `llm.history` | A copy of the current conversation. |
| `llm.reset()` | Clear the conversation back to the system prompt. |
| `llm.abort()` | Abort the request in flight; the pending call rejects. |
| `llm.close()` | Stop the Ollama server if this instance started it. |

A failed request never changes the history. Don't run overlapping `chat()` calls on one instance with `keepHistory: true`; create one instance per conversation, or use `keepHistory: false`.

## Tool calling

```js
const llm = createLLM({
  model: "llama3.1",
  tools: [{
    type: "function",
    function: {
      name: "getTime",
      description: "Returns the current time",
      parameters: { type: "object", properties: {} },
    },
  }],
});

const first = await llm.chat("What time is it?");
if (first.toolCalls.length) {
  const answer = await llm.chat({
    role: "tool",
    tool_name: first.toolCalls[0].function.name,
    content: new Date().toISOString(),
  });
  console.log(answer.content);
}
```

## Debug logging

```js
createLLM({ model: "gemma3:1b", debugLog: console.log });
```

```
[ollama-local-llm] Ollama not found at http://127.0.0.1:11434. Starting "ollama serve"...
[ollama-local-llm] Ollama is ready at http://127.0.0.1:11434
[ollama-local-llm] Model "gemma3:1b" is installed
[ollama-local-llm] Request { stream: true, options: { temperature: 0.7 }, messages: 2 }
[ollama-local-llm] Done { ms: 1840, replyChars: 212, doneReason: 'stop', replyTokens: 54, tokensPerSecond: 31.2 }
```

Message text is never logged, only counts and sizes. Any function works: `debugLog: (...args) => logger.debug(...args)`.

## CommonJS

The package is ESM-only. From CommonJS, use a dynamic import:

```js
const { createLLM } = await import("ollama-local-llm");
```

## Command line

The package also installs a terminal chat command.

```bash
npm install -g ollama-local-llm
ollama-local-llm                              # chat with gemma3:1b
ollama-local-llm llama3.2 --temperature 0.3   # another model

# or without installing it first
npx ollama-local-llm
```

| Option | Description |
| --- | --- |
| `[model]`, `-m, --model <name>` | Model to use. Default: `gemma3:1b`. |
| `-s, --system <text>` | System prompt. |
| `-t, --temperature <number>` | Sampling temperature. |
| `--host <url>` | Ollama server URL. |
| `--no-pull` | Don't download the model if it is missing. |
| `-d, --debug` | Print debug information. |
| `-h, --help`, `-v, --version` | Help and version. |

Inside the chat, type `/reset` to clear the conversation or `/exit` to quit (Ctrl+C works too).

While developing this package, run `npm link` in its folder to get the `ollama-local-llm` command pointing at your working copy.

## Code layout

Each file does one thing:

| File | Responsibility |
| --- | --- |
| `src/llm.js` | The `LocalLLM` class: `chat()`, `stream()`, history. Reads like a summary of the flow. |
| `src/config.js` | Splits your config into package settings and `ollama.chat()` arguments. |
| `src/server.js` | Checks that Ollama is running; starts and stops `ollama serve`. |
| `src/model.js` | Checks that the model is installed; downloads it if allowed. |
| `src/chat-request.js` | Merges config defaults with per-call overrides into one request. |
| `src/messages.js` | Turns a string / message / array into Ollama messages. |
| `src/responses.js` | Reads Ollama's reply (streaming or not) as one stream of responses. |
| `src/reply.js` | Collects the reply pieces into the final result. |
| `src/logger.js` | The `debugLog` wrapper (does nothing when not set). |
| `src/cli.js` | The terminal chat: argument parsing and the chat loop. |
| `bin/cli.mjs` | Three-line launcher for the `ollama-local-llm` command. |

Every conversation turn follows three steps in `llm.js`: `beginTurn` (build the request), `readChunks` (receive the reply), `completeTurn` (save it to history).

## License

MIT
