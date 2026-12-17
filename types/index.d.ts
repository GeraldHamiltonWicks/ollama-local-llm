import type {
  ChatRequest,
  ChatResponse,
  Message,
  ProgressResponse,
  ToolCall,
} from "ollama";

export type DebugLog = (...args: unknown[]) => void;

/** Arguments of `ollama.chat()` that can be set globally or per call (everything except model/messages/stream). */
export type ChatArgs = Omit<ChatRequest, "model" | "messages" | "stream">;

export interface LocalLLMConfig extends ChatArgs {
  /** Ollama model name, e.g. "gemma3:1b". */
  model: string;
  /** Request streaming from Ollama. Default: true. */
  stream?: boolean;
  /** System prompt added as the first message. */
  system?: string;
  /** Extra messages to seed the conversation with (after `system`). */
  messages?: Message[];
  /** Ollama server URL. Default: "http://127.0.0.1:11434". */
  host?: string;
  /** Start `ollama serve` if the server is not running (local hosts only). Default: true. */
  autoStart?: boolean;
  /** Download the model if it is not installed. Default: true. */
  autoPull?: boolean;
  /** How long to wait for a freshly started server, in ms. Default: 15000. */
  startTimeoutMs?: number;
  /** Remember the conversation between calls. Default: true. */
  keepHistory?: boolean;
  /** Pass `console.log` (or any function) to get debug output. Omit it for silence. */
  debugLog?: DebugLog;
  /** Called for every progress update while a model is being downloaded. */
  onPullProgress?: (progress: ProgressResponse) => void;
  /** Custom Ollama-compatible client. Disables automatic server management. */
  client?: {
    chat: (...args: any[]) => any;
    list: (...args: any[]) => any;
    pull: (...args: any[]) => any;
    abort?: () => void;
  };
}

export interface ChatCallOptions extends ChatArgs {
  /** Override `stream` for this call. */
  stream?: boolean;
  /** Called with each piece of reply text as it arrives. */
  onToken?: (token: string, chunk: StreamChunk) => void;
}

export interface StreamChunk {
  content: string;
  thinking: string;
  toolCalls: ToolCall[];
}

export interface ChatResult {
  /** Full reply text. */
  content: string;
  /** Reasoning text, for models that support `think`. Empty string otherwise. */
  thinking: string;
  /** Tool calls requested by the model. */
  toolCalls: ToolCall[];
  /** The assistant message as stored in history. */
  message: Message;
  /** Last raw response from Ollama (durations, token counts, done_reason...). */
  response: ChatResponse | undefined;
}

export type ChatInput = string | Message | Message[];

export class LocalLLM {
  constructor(config: LocalLLMConfig);
  readonly model: string;
  /** A copy of the current conversation. */
  readonly history: Message[];
  init(): Promise<void>;
  chat(input: ChatInput, options?: ChatCallOptions): Promise<ChatResult>;
  stream(input: ChatInput, options?: Omit<ChatCallOptions, "onToken" | "stream">): AsyncGenerator<StreamChunk, void, void>;
  reset(): void;
  abort(): void;
  close(): Promise<void>;
}

export function createLLM(config: LocalLLMConfig): LocalLLM;

export const DEFAULT_HOST: string;

export class OllamaServer {
  constructor(opts: { host: string; startTimeoutMs?: number; log?: DebugLog });
  readonly startedByUs: boolean;
  ensureRunning(opts?: { autoStart?: boolean }): Promise<void>;
  stop(): void;
}

export function isServerUp(host: string, timeoutMs?: number): Promise<boolean>;
