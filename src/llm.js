import { Ollama } from "ollama";
import { parseConfig } from "./config.js";
import { buildChatRequest } from "./chat-request.js";
import { toMessages } from "./messages.js";
import { ensureModelInstalled } from "./model.js";
import { ReplyCollector, isNotEmpty } from "./reply.js";
import { readResponses } from "./responses.js";
import { OllamaServer } from "./server.js";

export class LocalLLM {
  constructor(config = {}) {
    this.settings = parseConfig(config);
    this.log = this.settings.log;
    this.conversation = [...this.settings.seedMessages];
    this.readyPromise = null;

    // If the user brings their own client, they are in charge of the server.
    this.client = this.settings.client ?? new Ollama({ host: this.settings.host });
    this.server = this.settings.client ? null : this.createServer();
  }

  createServer() {
    return new OllamaServer({
      host: this.settings.host,
      startTimeoutMs: this.settings.startTimeoutMs,
      log: this.log,
    });
  }

  get model() {
    return this.settings.model;
  }

  /** A copy of the conversation so far. */
  get history() {
    return [...this.conversation];
  }

  // --- Setup ---------------------------------------------------------------

  /**
   * Starts Ollama (if needed) and makes sure the model is installed.
   * chat() and stream() call this for you, so calling it is optional.
   */
  init() {
    if (!this.readyPromise) {
      this.readyPromise = this.prepare().catch((error) => {
        this.readyPromise = null; // allow a retry on the next call
        throw error;
      });
    }
    return this.readyPromise;
  }

  async prepare() {
    await this.server?.ensureRunning({ autoStart: this.settings.autoStart });
    await ensureModelInstalled({
      client: this.client,
      model: this.settings.model,
      autoPull: this.settings.autoPull,
      log: this.log,
      onPullProgress: this.settings.onPullProgress,
    });
  }

  // --- Talking to the model ------------------------------------------------

  /**
   * Sends a message and resolves with the full reply.
   * Pass `onToken` to receive the text piece by piece while it is generated.
   */
  async chat(input, callOptions = {}) {
    const { onToken, ...overrides } = callOptions;
    const turn = await this.beginTurn(input, overrides);

    for await (const chunk of this.readChunks(turn)) {
      if (chunk.content) onToken?.(chunk.content, chunk);
    }

    return this.completeTurn(turn);
  }

  /**
   * Like chat(), but returns an async iterator of chunks. Always streams.
   * The conversation history is updated when the iterator finishes.
   */
  async *stream(input, overrides = {}) {
    const turn = await this.beginTurn(input, { ...overrides, stream: true });

    yield* this.readChunks(turn);

    this.completeTurn(turn);
  }

  // The three steps of every conversation turn: begin -> read chunks -> complete.

  async beginTurn(input, overrides) {
    await this.init();

    const newMessages = toMessages(input);
    const request = buildChatRequest({
      model: this.settings.model,
      messages: [...this.messagesToSend(), ...newMessages],
      defaults: this.settings.chatDefaults,
      overrides,
    });
    this.log("Request", summarizeRequest(request));

    return { newMessages, request, reply: new ReplyCollector(), startedAt: Date.now() };
  }

  async *readChunks(turn) {
    try {
      for await (const response of readResponses(this.client, turn.request)) {
        const chunk = turn.reply.add(response);
        if (isNotEmpty(chunk)) yield chunk;
      }
    } catch (error) {
      this.log("Request failed:", error?.message ?? error);
      throw error; // history was not touched, so there is nothing to undo
    }
  }

  completeTurn(turn) {
    const result = turn.reply.toResult();

    if (this.settings.keepHistory) {
      this.conversation.push(...turn.newMessages, result.message);
    }

    this.log("Done", summarizeResult(result, turn.startedAt));
    return result;
  }

  messagesToSend() {
    return this.settings.keepHistory ? this.conversation : this.settings.seedMessages;
  }

  // --- Housekeeping --------------------------------------------------------

  /** Forgets the conversation, keeping only the system prompt / seed messages. */
  reset() {
    this.conversation = [...this.settings.seedMessages];
    this.log("History reset");
  }

  /** Cancels the request in progress; the pending chat() / stream() rejects. */
  abort() {
    this.client.abort?.();
  }

  /** Stops the Ollama server, but only if this instance started it. */
  async close() {
    this.server?.stop();
    this.readyPromise = null;
  }
}

export function createLLM(config) {
  return new LocalLLM(config);
}

// --- Debug log helpers (never include message text) --------------------------

function summarizeRequest(request) {
  const { messages, tools, ...otherArguments } = request;
  return { ...otherArguments, messages: messages.length, tools: tools?.length };
}

function summarizeResult(result, startedAt) {
  const response = result.response ?? {};
  return {
    ms: Date.now() - startedAt,
    replyChars: result.content.length,
    doneReason: response.done_reason,
    promptTokens: response.prompt_eval_count,
    replyTokens: response.eval_count,
    tokensPerSecond: tokensPerSecond(response),
  };
}

function tokensPerSecond({ eval_count, eval_duration }) {
  if (!eval_count || !eval_duration) return undefined;
  const seconds = eval_duration / 1e9; // Ollama reports nanoseconds
  return Number((eval_count / seconds).toFixed(1));
}
