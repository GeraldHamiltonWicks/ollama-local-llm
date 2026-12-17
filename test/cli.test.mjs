import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { buildLLMConfig, parseCliArgs } from "../src/cli.js";

const CLI_PATH = new URL("../bin/cli.mjs", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");

function runCli(...args) {
  return spawnSync(process.execPath, [CLI_PATH, ...args], { encoding: "utf8" });
}

test("defaults", () => {
  const args = parseCliArgs([]);
  assert.equal(args.model, "gemma3:1b");
  assert.equal(args.autoPull, true);
  assert.equal(args.debug, false);
  assert.equal(args.temperature, undefined);
});

test("model can be given as a flag or as the first argument", () => {
  assert.equal(parseCliArgs(["--model", "llama3.2"]).model, "llama3.2");
  assert.equal(parseCliArgs(["-m", "llama3.2"]).model, "llama3.2");
  assert.equal(parseCliArgs(["llama3.2"]).model, "llama3.2");
});

test("flags are parsed", () => {
  const args = parseCliArgs(["-s", "Be brief.", "-t", "0.3", "--host", "http://127.0.0.1:9999", "--no-pull", "-d"]);
  assert.equal(args.system, "Be brief.");
  assert.equal(args.temperature, 0.3);
  assert.equal(args.host, "http://127.0.0.1:9999");
  assert.equal(args.autoPull, false);
  assert.equal(args.debug, true);
});

test("bad input throws a friendly error", () => {
  assert.throws(() => parseCliArgs(["--temperature", "hot"]), /--temperature must be a number/);
  assert.throws(() => parseCliArgs(["--nope"]), /nope/);
});

test("buildLLMConfig maps args to a createLLM config", () => {
  const config = buildLLMConfig(parseCliArgs(["llama3.2", "-t", "0.5", "-d"]));
  assert.equal(config.model, "llama3.2");
  assert.deepEqual(config.options, { temperature: 0.5 });
  assert.equal(config.debugLog, console.log);

  const quiet = buildLLMConfig(parseCliArgs([]));
  assert.equal(quiet.options, undefined);
  assert.equal(quiet.debugLog, undefined);
});

test("--help and --version exit with 0", () => {
  const help = runCli("--help");
  assert.equal(help.status, 0);
  assert.match(help.stdout, /Usage:/);

  const version = runCli("--version");
  assert.equal(version.status, 0);
  assert.match(version.stdout.trim(), /^\d+\.\d+\.\d+/);
});

test("unknown option exits with 2", () => {
  const result = runCli("--nope");
  assert.equal(result.status, 2);
  assert.match(result.stderr, /--help/);
});
