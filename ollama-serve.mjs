import { spawn } from "node:child_process";

export const OLLAMA_HOST = "http://127.0.0.1:11434";

let childProcess = null;
let startedByScript = false;

async function isOllamaUp() {
  try {
    const res = await fetch(OLLAMA_HOST);
    return res.ok;
  } catch {
    return false;
  }
}

export async function ensureOllamaRunning(timeoutMs = 15000) {
  if (await isOllamaUp()) {
    return;
  }

  let spawnError = null;

  childProcess = spawn("ollama", ["serve"], {
    stdio: "ignore",
    detached: false,
  });
  startedByScript = true;

  // Captura o erro (ex.: ollama fora do PATH) para lançar no fluxo principal
  childProcess.on("error", (err) => {
    spawnError = err;
  });

  const startTime = Date.now();
  while (Date.now() - startTime < timeoutMs) {
    if (spawnError) {
      stopOllamaIfStarted();
      throw new Error(
        `Não foi possível executar 'ollama serve'. Verifique se o Ollama está instalado no PATH (${spawnError.message}).`
      );
    }
    if (await isOllamaUp()) {
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 300));
  }

  stopOllamaIfStarted();
  throw new Error("O 'ollama serve' demorou mais que o esperado para iniciar.");
}

export async function ensureModel(model) {
  const { models } = await ollama.list();
  const installed = models.some(
    (m) => m.name === model || m.name === `${model}:latest`
  );
  if (installed) return;

  console.log(`Modelo '${model}' não encontrado. Baixando (só na primeira vez)...`);
  const stream = await ollama.pull({ model, stream: true });
  let lastStatus = "";
  for await (const part of stream) {
    if (part.total && part.completed) {
      const pct = ((part.completed / part.total) * 100).toFixed(0);
      output.write(`\r${part.status}: ${pct}%   `);
    } else if (part.status !== lastStatus) {
      output.write(`\n${part.status}`);
      lastStatus = part.status;
    }
  }
  output.write("\nModelo pronto.\n\n");
}

export function stopOllamaIfStarted() {
  if (startedByScript && childProcess && !childProcess.killed) {
    childProcess.kill();
  }
  childProcess = null;
  startedByScript = false;
}

// Garante que o servidor iniciado pelo script não fique órfão
process.on("exit", stopOllamaIfStarted);