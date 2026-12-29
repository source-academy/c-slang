/**
 * Exercises CEvaluator against a mocked IRunnerPlugin -- no real Worker, host, or Rollup bundle
 * needed. Run via `yarn test:conductor` (see package.json): that script bundles this file with
 * esbuild (not just `tsc`) and runs the result with plain `node`, because @sourceacademy/
 * conductor is ESM-only and CEvaluator's own CommonJS-compiled `require()` calls can't resolve
 * it -- only a real bundler, resolving the package's exports map and flattening every import
 * into one file, gets this to actually execute. See CEvaluator.ts's header comment for the full
 * CommonJS/ESM story.
 */
import type { IRunnerPlugin } from "@sourceacademy/conductor/runner";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import CEvaluator from "./CEvaluator";

interface LogEntry {
  type: "output" | "result" | "error" | "status";
  [key: string]: unknown;
}

function makeMockConductor() {
  const log: LogEntry[] = [];
  const conductor = {
    log,
    requestFile: async () => undefined,
    requestChunk: async () => ({ chunk: "" }),
    requestInput: async () => "",
    tryRequestInput: () => undefined,
    sendOutput: (m: string) => log.push({ type: "output", m }),
    sendResult: (r: unknown) => log.push({ type: "result", r }),
    sendError: (e?: {
      name?: string;
      errorType?: unknown;
      message?: string;
      line?: number;
      column?: number;
    }) =>
      log.push({
        type: "error",
        name: e?.name,
        errorType: e?.errorType,
        message: e?.message,
        line: e?.line,
        column: e?.column,
      }),
    updateStatus: (s: unknown, active: boolean) => log.push({ type: "status", s, active }),
    hostLoadPlugin: async () => {},
    hostQueryPluginResolutions: async () => ({}),
    registerPlugin: (() => {
      throw new Error("not used in this test");
    }),
    unregisterPlugin: () => {},
    registerModule: (() => {
      throw new Error("not used in this test");
    }),
    unregisterModule: () => {},
    importAndRegisterExternalPlugin: async () => {
      throw new Error("not used in this test");
    },
    importAndRegisterExternalModule: async () => {
      throw new Error("not used in this test");
    },
  };
  return conductor;
}

async function evaluate(source: string) {
  const conductor = makeMockConductor();
  const ev = new CEvaluator(conductor as unknown as IRunnerPlugin);
  const result = await ev.evaluateChunk(source);
  assert.ok(!conductor.log.some(e => e.type === "result"), "the runner sends the returned result");
  if (result !== undefined) conductor.log.push({ type: "result", r: result });
  return conductor.log;
}

async function testValidProgram() {
  // The legacy print builtin is available without a header.
  const log = await evaluate(`
    int main() { print(42); return 7; }
  `);
  const output = log.find((e) => e.type === "output");
  const result = log.find((e) => e.type === "result");
  assert.ok(output, "expected an output message");
  assert.equal(output!.m, "42");
  assert.ok(result, "expected a result message");
  assert.equal(result!.r, 7);
  assert.ok(
    !log.some((e) => e.type === "error"),
    "a valid program should not send an error",
  );
}

async function testOneMessagePerPrint() {
  const log = await evaluate(`int main() { print(1); print("a\\nb"); print(2); return 0; }`);
  const output = log.filter((e) => e.type === "output").map((e) => e.m);
  assert.equal(output.length, 3);
  assert.ok(output.every((m) => !(m as string).endsWith("\n")), "no trailing newline");
  assert.deepEqual([output[0], output[2]], ["1", "2"]);
}

async function testSyntaxError() {
  const log = await evaluate("int main( { return 0; }");
  const error = log.find((e) => e.type === "error");
  assert.ok(error, "expected an error message");
  assert.equal(error!.errorType, "__evaluator_syntax");
  assert.equal(error!.line, 1);
  assert.equal(typeof error!.column, "number");
}

async function testTypeError() {
  const log = await evaluate('int main() { return "oops"; }');
  const error = log.find((e) => e.type === "error");
  assert.ok(error, "expected an error message");
  assert.equal(error!.errorType, "__evaluator");
  assert.equal(error!.line, 1);
}

async function testRuntimeError() {
  const log = await evaluate('#include <string.h>\nint main() { char a[4] = "abc"; memcpy(a, a, 1); return 0; }');
  const error = log.find((e) => e.type === "error");
  assert.ok(error, "expected an error message");
  assert.equal(error!.errorType, "__evaluator_runtime");
  assert.match(error!.message as string, /memcpy: overlapping ranges/);
}

async function testStringLibrary() {
  for (const name of ["manual-prototypes", "memcpy-objects", "initialization", "effective-types"]) {
    const log = await evaluate(readFileSync(`test/b1-string-${name}.c`, "utf8"));
    assert.ok(!log.some(e => e.type === "error"), name);
    assert.equal(log.find(e => e.type === "result")?.r, 0, name);
  }
}

async function testFaultMessageNamesTheOverrunObject() {
  // Deep recursion would also exercise B3.1, but registering each frame's
  // locals is a linear scan over every currently-live range (StorageRanges,
  // B1) - turning default-stack-depth recursion (~100k+ frames) quadratic and
  // impractically slow for a unit test. This exercises B3.3's message
  // enrichment instead, which needs no depth at all.
  const log = await evaluate(
    "int main() { int a[4] = {1, 2, 3, 4}; a[10] = 1; return 0; }",
  );
  const error = log.find((e) => e.type === "error");
  assert.ok(error, "expected an error message");
  assert.equal(error!.errorType, "__evaluator_runtime");
  assert.match(error!.message as string, /24 byte\(s\) past the end of 'a'/);
}

// B4.5: an unsequenced conflict the runtime observes is a fatal runtime error,
// so it is the one B4 diagnostic that reaches a Source Academy host today.
async function testUnsequencedAccessIsARuntimeError() {
  const log = await evaluate("int main() { int i = 1; return i++ + i++; }");
  const error = log.find((e) => e.type === "error");
  assert.ok(error, "expected an error message");
  assert.equal(error!.errorType, "__evaluator_runtime");
  assert.match(error!.message as string, /undefined behaviour: 'i' is modified by both/);
}

async function testStatusUpdatesBracketEvaluation() {
  const log = await evaluate("int main() { return 0; }");
  const statuses = log.filter((e) => e.type === "status");
  assert.equal(statuses.length, 2, "expected exactly one RUNNING-start and one RUNNING-end");
  assert.equal(statuses[0].active, true);
  assert.equal(statuses[1].active, false);
}

async function main() {
  const tests: [string, () => Promise<void>][] = [
    ["valid program produces output and result", testValidProgram],
    ["syntax error carries structured line/column", testSyntaxError],
    ["type error carries structured line/column", testTypeError],
    ["library memory errors retain their function and reason", testRuntimeError],
    ["a memory fault names the overrun object, not a bare address", testFaultMessageNamesTheOverrunObject],
    ["string library fixtures run through Conductor", testStringLibrary],
    ["an unsequenced conflict is reported as a runtime error", testUnsequencedAccessIsARuntimeError],
    ["status is toggled around evaluation", testStatusUpdatesBracketEvaluation],
    ["each print is one message, without its newline", testOneMessagePerPrint],
  ];

  let failures = 0;
  for (const [name, fn] of tests) {
    try {
      await fn();
      console.log(`ok - ${name}`);
    } catch (e) {
      failures++;
      console.error(`FAIL - ${name}`);
      console.error(e);
    }
  }

  if (failures > 0) {
    console.error(`\n${failures}/${tests.length} test(s) failed`);
    process.exit(1);
  }
  console.log(`\nall ${tests.length} test(s) passed`);
}

main();
