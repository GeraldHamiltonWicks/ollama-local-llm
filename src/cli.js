import { readFileSync } from "node:fs";
import { stdin, stdout } from "node:process";
import readline from "node:readline/promises";
import { parseArgs } from "node:util";
import { createLLM } from "./llm.js";

const DEFAULT_MODEL = "gemma3:1b";
const DEFAULT_SYSTEM_PROMPT = "You are an AI assistant that answers clearly and concisely.";

const EXIT_OK = 0;
const EXIT_ERROR = 1;
const EXIT_BAD_USAGE = 2;

const HELP_TEXT = `ollama-local-llm: chat with a local Ollama model in your terminal

Usage:
  ollama-local-llm [model] [options]

Options:
  -m, --model <name>        Model to use (default: ${DEFAULT_MODEL})
  -s, --system <text>       System prompt
  -t, --temperature <0-2>   Sampling temperature
      --host <url>          Ollama server URL (default: http://127.0.0.1:11434)
      --no-pull             Do not download the model if it is missing
  -d, --debug               Print debug information
  -h, --help                Show this help
  -v, --version             Show the version

In the chat:
  /reset   clear the conversation
  /exit    quit (Ctrl+C works too)

Examples:
  ollama-local-llm
  ollama-local-llm llama3.2 --temperature 0.3
  ollama-local-llm -m gemma3:1b -s "Answer in one sentence." --debug
`;

// --- Command line arguments -------------------------------------------------

/**
 * Reads the command line. Throws an Error with a friendly message on bad input.
 * @param {string[]} argv  Arguments without "node" and the script path.
 */
export function parseCliArgs(argv) {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      model: { type: "string", short: "m" },
      system: { type: "string", short: "s", default: DEFAULT_SYSTEM_PROMPT },
      temperature: { type: "string", short: "t" },
      host: { type: "string" },
      "no-pull": { type: "boolean", default: false },
      debug: { type: "boolean", short: "d", default: false },
      help: { type: "boolean", short: "h", default: false },
      version: { type: "boolean", short: "v", default: false },
    },
  });

  return {
    model: values.model ?? positionals[0] ?? DEFAULT_MODEL,
    system: values.system,
    temperature: parseTemperature(values.temperature),
    host: values.host,
    autoPull: !values["no-pull"],
    debug: values.debug,
    help: values.help,
    version: values.version,
  };
}

function parseTemperature(text) {
  if (text === undefined) return undefined;

  const temperature = Number(text);
  if (text.trim() === "" || !Number.isFinite(temperature)) {
    throw new Error(`--temperature must be a number, got "${text}".`);
  }
  return temperature;
}

/** Converts the command line arguments into a createLLM() config. */
export function buildLLMConfig(args) {
  return {
    model: args.model,
    system: args.system,
    host: args.host,
    autoPull: args.autoPull,
    options: args.temperature === undefined ? undefined : { temperature: args.temperature },
    debugLog: args.debug ? console.log : undefined,
  };
}

// --- Entry point --------------------------------------------------------------

/**
 * Runs the CLI and returns the process exit code.
 * @param {string[]} argv
 */
export async function main(argv) {
  let args;
  try {
    args = parseCliArgs(argv);
  } catch (error) {
    console.error(`Error: ${error.message}\nRun "ollama-local-llm --help" for usage.`);
    return EXIT_BAD_USAGE;
  }

  if (args.help) {
    console.log(HELP_TEXT);
    return EXIT_OK;
  }
  if (args.version) {
    console.log(readPackageVersion());
    return EXIT_OK;
  }

  return runChat(args);
}

function readPackageVersion() {
  const packageJsonUrl = new URL("../package.json", import.meta.url);
  return JSON.parse(readFileSync(packageJsonUrl, "utf8")).version;
}

// --- Interactive chat ---------------------------------------------------------

async function runChat(args) {
  const llm = createLLM(buildLLMConfig(args));
  const readlineInterface = readline.createInterface({ input: stdin, output: stdout, prompt: "You: " });
  // Start collecting lines right away, so piped input is not lost while Ollama starts up.
  const lines = readlineInterface[Symbol.asyncIterator]();
  const session = { exiting: false };

  readlineInterface.on("SIGINT", () => {
    console.log("\nExiting...");
    session.exiting = true;
    llm.abort(); // stop a reply that is still being generated
    readlineInterface.close(); // ends the line iterator, which ends the chat loop
  });

  try {
    console.log("Checking Ollama...");
    await llm.init();

    console.log(`Chat started with ${args.model}. Type your question (Ctrl+C to exit, /reset to clear history).\n`);
    await chatLoop(llm, readlineInterface, lines, session);
    return EXIT_OK;
  } catch (error) {
    if (!session.exiting) console.error(error.message);
    return session.exiting ? EXIT_OK : EXIT_ERROR;
  } finally {
    readlineInterface.close();
    await llm.close(); // stops Ollama only if this command started it
  }
}

async function chatLoop(llm, readlineInterface, lines, session) {
  readlineInterface.prompt();

  for await (const line of lines) {
    const text = line.trim();
    if (text === "/exit") return;

    await handleLine(llm, text, session);
    if (session.exiting) return;

    readlineInterface.prompt();
  }
}

async function handleLine(llm, text, session) {
  if (text === "") return;

  if (text === "/reset") {
    llm.reset();
    console.log("History cleared.\n");
    return;
  }

  await printAnswer(llm, text, session);
}

async function printAnswer(llm, text, session) {
  stdout.write("AI: ");
  try {
    await llm.chat(text, { onToken: (token) => stdout.write(token) });
    stdout.write("\n\n");
  } catch (error) {
    if (session.exiting) return; // the user pressed Ctrl+C, not a real error
    console.error("\nError talking to Ollama:", error.message, "\n");
  }
}
