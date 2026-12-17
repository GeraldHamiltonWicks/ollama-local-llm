import readline from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";
import { Ollama } from "ollama";
import {
  OLLAMA_HOST,
  ensureOllamaRunning,
  stopOllamaIfStarted,
} from "./ollama-serve.mjs";

const MODEL = "gemma3:1b";

// Usa 127.0.0.1 explicitamente (evita problemas de localhost -> IPv6)
const ollama = new Ollama({ host: OLLAMA_HOST });

const messages = [
  {
    role: "system",
    content: "Você é um assistente de IA que responde de forma clara e objetiva.",
  },
];

const rl = readline.createInterface({ input, output });

function shutdown(code = 0) {
  rl.close();
  stopOllamaIfStarted();
  process.exit(code);
}

rl.on("SIGINT", () => {
  console.log("\nEncerrando...");
  shutdown(0);
});

async function main() {
  console.log("Verificando o Ollama...");
  try {
    await ensureOllamaRunning();
  } catch (err) {
    console.error(err.message);
    shutdown(1);
  }

  console.log(`Chat iniciado com ${MODEL}. Digite sua pergunta (Ctrl+C ou Ctrl+Z para sair).\n`);

  while (true) {
    let question;
    try {
      question = await rl.question("Você: ");
    } catch {
      // Sai ao fechar o stdin (Ctrl+Z no Windows / Ctrl+D no Linux/macOS)
      break;
    }

    const trimmed = question.trim();
    if (!trimmed) {
      continue;
    }

    messages.push({ role: "user", content: trimmed });
    output.write("Gerando resposta...\nIA: ");

    try {
      const responseStream = await ollama.chat({
        model: MODEL,
        messages,
        stream: true,
        options: {
          temperature: 0.7,
          top_k: 40,
        },
      });

      let fullReply = "";

      for await (const part of responseStream) {
        const token = part.message?.content ?? "";
        if (token) {
          output.write(token);
          fullReply += token;
        }
      }

      messages.push({ role: "assistant", content: fullReply });
      output.write("\n\n");
    } catch (err) {
      messages.pop();
      console.error("\nErro ao comunicar com o Ollama:", err.message || err, "\n");
    }
  }

  shutdown(0);
}

main();