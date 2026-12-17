import { spawn } from "node:child_process";

const OLLAMA_COMMAND = "ollama";
const DEFAULT_PORT = 11434;
const LOCAL_HOSTNAMES = ["127.0.0.1", "localhost", "::1", "[::1]"];
const PING_TIMEOUT_MS = 1500;
const POLL_INTERVAL_MS = 300;

/**
 * Returns true when an Ollama server answers at `host`.
 */
export async function isServerUp(host, timeoutMs = PING_TIMEOUT_MS) {
  try {
    const response = await fetch(host, { signal: AbortSignal.timeout(timeoutMs) });
    return response.ok;
  } catch {
    return false;
  }
}

/**
 * Makes sure an Ollama server is reachable.
 * If it isn't, starts `ollama serve` (local hosts only) and stops it again on `stop()`.
 */
export class OllamaServer {
  child = null; // the `ollama serve` process, only set if we started it

  constructor({ host, startTimeoutMs = 15000, log = () => {} }) {
    this.host = host;
    this.startTimeoutMs = startTimeoutMs;
    this.log = log;
  }

  get startedByUs() {
    return this.child !== null;
  }

  async ensureRunning({ autoStart = true } = {}) {
    if (await isServerUp(this.host)) {
      this.log(`Ollama is already running at ${this.host}`);
      return;
    }

    this.assertCanStart(autoStart);
    await this.start();
  }

  /** Stops the server, but only if we started it. */
  stop() {
    if (!this.child) return;

    this.log("Stopping the Ollama server started by this package");
    this.child.kill();
    this.child = null;
  }

  assertCanStart(autoStart) {
    if (!autoStart) {
      throw new Error(
        `Ollama is not reachable at ${this.host} and "autoStart" is disabled. Start it with "ollama serve".`
      );
    }
    if (!isLocalHost(this.host)) {
      throw new Error(
        `Ollama is not reachable at ${this.host}. Auto-start only works for local hosts (127.0.0.1 / localhost).`
      );
    }
  }

  async start() {
    this.log(`Ollama not found at ${this.host}. Starting "${OLLAMA_COMMAND} serve"...`);

    const { child, status } = launchOllama(this.host, this.log);
    this.child = child;

    try {
      await this.waitUntilReady(status);
    } catch (error) {
      this.stop();
      throw error;
    }
    this.log(`Ollama is ready at ${this.host}`);
  }

  async waitUntilReady(status) {
    const deadline = Date.now() + this.startTimeoutMs;

    while (Date.now() < deadline) {
      if (status.spawnError) {
        throw new Error(
          `Could not run "${OLLAMA_COMMAND} serve". Make sure Ollama is installed and on your PATH ` +
            `(https://ollama.com/download). Details: ${status.spawnError.message}`
        );
      }
      if (status.exited) {
        throw new Error(
          `"${OLLAMA_COMMAND} serve" stopped before it was ready (code ${status.exitCode}). ${status.stderr}`.trim()
        );
      }
      if (await isServerUp(this.host)) return;

      await sleep(POLL_INTERVAL_MS);
    }

    throw new Error(
      `"${OLLAMA_COMMAND} serve" took longer than ${this.startTimeoutMs}ms to start. ` +
        `Increase "startTimeoutMs" or start Ollama manually.`
    );
  }
}

function isLocalHost(host) {
  return LOCAL_HOSTNAMES.includes(new URL(host).hostname);
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Spawns `ollama serve` and returns the process plus a `status` object
 * that is updated live (spawn error, early exit, stderr output).
 */
function launchOllama(host, log) {
  const { hostname, port } = new URL(host);
  const child = spawn(OLLAMA_COMMAND, ["serve"], {
    stdio: ["ignore", "ignore", "pipe"],
    env: { ...process.env, OLLAMA_HOST: `${hostname}:${port || DEFAULT_PORT}` },
  });

  const status = { spawnError: null, exited: false, exitCode: null, stderr: "" };

  child.on("error", (error) => {
    status.spawnError = error;
  });
  child.on("exit", (code) => {
    status.exited = true;
    status.exitCode = code;
  });
  child.stderr.on("data", (data) => {
    const text = data.toString();
    status.stderr = (status.stderr + text).slice(-2000); // keep only the last part
    log("[ollama serve]", text.trimEnd());
  });

  killWhenNodeExits(child);
  return { child, status };
}

// --- Cleanup: never leave an `ollama serve` we started running after Node exits ---

const startedProcesses = new Set();
let exitHookInstalled = false;

function killWhenNodeExits(child) {
  startedProcesses.add(child);
  child.on("exit", () => startedProcesses.delete(child));

  if (exitHookInstalled) return;
  exitHookInstalled = true;
  process.on("exit", () => {
    for (const startedProcess of startedProcesses) startedProcess.kill();
  });
}
