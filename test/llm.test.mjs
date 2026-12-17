import { test } from "node:test";
import assert from "node:assert/strict";
import { createLLM } from "../src/index.js";

/** Minimal fake of the `ollama` client. */
function fakeClient({ installed = ["gemma3:1b"], reply = ["Hel", "lo", "!"], failChat = false } = {}) {
  const calls = { chat: [], pull: [], list: 0 };
  return {
    calls,
    async list() {
      calls.list++;
      return { models: installed.map((name) => ({ name })) };
    },
    async pull(req) {
      calls.pull.push(req);
      installed.push(req.model.includes(":") ? req.model : `${req.model}:latest`);
      return (async function* () {
        yield { status: "pulling manifest" };
        yield { status: "downloading", total: 100, completed: 50 };
        yield { status: "downloading", total: 100, completed: 100 };
        yield { status: "success" };
      })();
    },
    async chat(req) {
      calls.chat.push(structuredClone(req));
      if (failChat) throw new Error("boom");
      if (!req.stream) {
        return { message: { role: "assistant", content: reply.join("") }, done: true };
      }
      return (async function* () {
        for (const content of reply) yield { message: { role: "assistant", content }, done: false };
        yield { message: { role: "assistant", content: "" }, done: true, done_reason: "stop", eval_count: 3, eval_duration: 1e9 };
      })();
    },
  };
}

test("requires a model", () => {
  assert.throws(() => createLLM({}), /model/);
});

test("chat streams tokens, returns the full reply and keeps history", async () => {
  const client = fakeClient();
  const llm = createLLM({ model: "gemma3:1b", system: "Be brief.", client });
  const tokens = [];
  const result = await llm.chat("Hi", { onToken: (t) => tokens.push(t) });

  assert.deepEqual(tokens, ["Hel", "lo", "!"]);
  assert.equal(result.content, "Hello!");
  assert.deepEqual(
    llm.history.map((m) => [m.role, m.content]),
    [["system", "Be brief."], ["user", "Hi"], ["assistant", "Hello!"]]
  );

  await llm.chat("Again");
  assert.equal(client.calls.chat[1].messages.length, 4); // system, user, assistant, user
  llm.reset();
  assert.equal(llm.history.length, 1);
});

test("keepHistory: false sends only the seed + new message", async () => {
  const client = fakeClient();
  const llm = createLLM({ model: "gemma3:1b", system: "S", keepHistory: false, client });
  await llm.chat("one");
  await llm.chat("two");
  assert.equal(client.calls.chat[1].messages.length, 2);
  assert.equal(llm.history.length, 1);
});

test("non-streaming mode works and still calls onToken once", async () => {
  const client = fakeClient();
  const llm = createLLM({ model: "gemma3:1b", stream: false, client });
  const tokens = [];
  const result = await llm.chat("Hi", { onToken: (t) => tokens.push(t) });
  assert.equal(client.calls.chat[0].stream, false);
  assert.equal(result.content, "Hello!");
  assert.deepEqual(tokens, ["Hello!"]);
});

test("stream() yields chunks and always streams", async () => {
  const client = fakeClient();
  const llm = createLLM({ model: "gemma3:1b", stream: false, client });
  let text = "";
  for await (const chunk of llm.stream("Hi")) text += chunk.content;
  assert.equal(text, "Hello!");
  assert.equal(client.calls.chat[0].stream, true);
  assert.equal(llm.history.at(-1).content, "Hello!");
});

test("config and per-call args are forwarded to ollama.chat; options are merged", async () => {
  const client = fakeClient();
  const llm = createLLM({
    model: "gemma3:1b",
    client,
    options: { temperature: 0.7, top_k: 40 },
    keep_alive: "10m",
    format: "json",
  });
  await llm.chat("Hi", { options: { temperature: 0 }, think: false });
  const req = client.calls.chat[0];
  assert.equal(req.model, "gemma3:1b");
  assert.deepEqual(req.options, { temperature: 0, top_k: 40 });
  assert.equal(req.keep_alive, "10m");
  assert.equal(req.format, "json");
  assert.equal(req.think, false);
});

test("a failed request leaves history untouched", async () => {
  const llm = createLLM({ model: "gemma3:1b", client: fakeClient({ failChat: true }) });
  await assert.rejects(llm.chat("Hi"), /boom/);
  assert.equal(llm.history.length, 0);
});

test("missing model: autoPull downloads it", async () => {
  const client = fakeClient({ installed: [] });
  const progress = [];
  const llm = createLLM({ model: "gemma3:1b", client, onPullProgress: (p) => progress.push(p.status) });
  await llm.chat("Hi");
  assert.equal(client.calls.pull.length, 1);
  assert.ok(progress.includes("success"));
});

test("missing model: autoPull false gives a helpful error", async () => {
  const client = fakeClient({ installed: [] });
  const llm = createLLM({ model: "gemma3:1b", client, autoPull: false });
  await assert.rejects(llm.chat("Hi"), /ollama pull gemma3:1b/);
  assert.equal(client.calls.pull.length, 0);
});

test("model without a tag matches :latest", async () => {
  const client = fakeClient({ installed: ["llama3:latest"] });
  const llm = createLLM({ model: "llama3", client });
  await llm.chat("Hi");
  assert.equal(client.calls.pull.length, 0);
});

test("debugLog receives output; without it nothing is logged", async () => {
  const logs = [];
  const logged = createLLM({ model: "gemma3:1b", client: fakeClient(), debugLog: (...a) => logs.push(a) });
  await logged.chat("Hi");
  assert.ok(logs.length > 0);
  assert.equal(logs[0][0], "[ollama-local-llm]");

  const original = console.log;
  let called = false;
  console.log = () => (called = true);
  try {
    await createLLM({ model: "gemma3:1b", client: fakeClient() }).chat("Hi");
  } finally {
    console.log = original;
  }
  assert.equal(called, false);
});

test("tool-call messages are stored and tool results can be sent back", async () => {
  const client = fakeClient();
  client.chat = async (req) => {
    client.calls.chat.push(structuredClone(req));
    return (async function* () {
      yield {
        message: { role: "assistant", content: "", tool_calls: [{ function: { name: "getTime", arguments: {} } }] },
        done: true,
      };
    })();
  };
  const llm = createLLM({ model: "gemma3:1b", client, tools: [{ type: "function", function: { name: "getTime" } }] });
  const result = await llm.chat("What time is it?");
  assert.equal(result.toolCalls[0].function.name, "getTime");
  assert.equal(llm.history.at(-1).tool_calls.length, 1);

  await llm.chat({ role: "tool", tool_name: "getTime", content: "12:00" });
  assert.equal(client.calls.chat[1].messages.at(-1).role, "tool");
});
