// Interactive terminal chat. Run with: npm run chat
// (or: node examples/cli-chat.mjs [model])
import readline from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";
import { createLLM } from "../src/index.js"; // in your project: from "ollama-local-llm"

const MODEL = process.argv[2] ?? "gemma3:1b";

const llm = createLLM({
  model: MODEL,
  system: "You are an AI assistant that answers clearly and concisely.",
  options: { temperature: 0.7, top_k: 40 },
  debugLog: process.env.DEBUG ? console.log : undefined,
});

const rl = readline.createInterface({ input, output });

async function shutdown(code = 0) {
  rl.close();
  await llm.close(); // stops Ollama only if this script started it
  process.exit(code);
}

rl.on("SIGINT", () => {
  console.log("\nExiting...");
  shutdown(0);
});

console.log("Checking Ollama...");
try {
  await llm.init();
} catch (err) {
  console.error(err.message);
  await shutdown(1);
}

console.log(`Chat started with ${MODEL}. Type your question (Ctrl+C to exit, /reset to clear history).\n`);

while (true) {
  let question;
  try {
    question = await rl.question("You: ");
  } catch {
    break; // stdin closed (Ctrl+Z on Windows / Ctrl+D on Linux/macOS)
  }

  const text = question.trim();
  if (!text) continue;
  if (text === "/reset") {
    llm.reset();
    console.log("History cleared.\n");
    continue;
  }

  output.write("AI: ");
  try {
    await llm.chat(text, { onToken: (token) => output.write(token) });
    output.write("\n\n");
  } catch (err) {
    console.error("\nError talking to Ollama:", err.message || err, "\n");
  }
}

await shutdown(0);
