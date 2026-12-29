import { describe, expect, test } from "@jest/globals";
import { Conduit } from "@sourceacademy/conductor/conduit";
import { BasicHostPlugin } from "@sourceacademy/conductor/host";
import { readFileSync } from "fs";
import * as path from "path";
import { dirname } from "path";
import { fileURLToPath } from "url";
import { Worker } from "worker_threads";

const BUNDLE = path.resolve(
  dirname(fileURLToPath(import.meta.url)),
  "../dist/conductor/CCompilerEvaluator.js",
);

// Runs the bundle with what a browser's worker has: self, and no require, process
// or module for its libraries to find. The frontend starts a module worker, so the
// bundle runs in strict mode.
const WORKER = `
const { parentPort, workerData } = require("worker_threads");
const code = require("fs").readFileSync(workerData, "utf8");
const importScripts = () => {};
parentPort.location = { href: "https://example.org/evaluator.js" };
new Function("require", "process", "module", "self", "importScripts", '"use strict";' + code)(
  undefined, undefined, undefined, parentPort, importScripts,
);
`;

async function evaluate(source) {
  const worker = new Worker(WORKER, { eval: true, workerData: BUNDLE });
  const wrappers = new Map();
  const link = {
    postMessage: (message, transfer) => worker.postMessage(message, transfer),
    addEventListener(type, listener) {
      const wrapped = type === "message" ? (data) => listener({ data }) : listener;
      wrappers.set(listener, wrapped);
      worker.on(type, wrapped);
    },
    removeEventListener: (type, listener) => worker.off(type, wrappers.get(listener)),
    terminate: () => worker.terminate(),
  };

  const log = [];
  let settle;
  const settled = new Promise((resolve) => (settle = resolve));
  class Host extends BasicHostPlugin {
    async requestFile() {
      return source;
    }
    async requestLoadPlugin() {}
    queryPluginResolutions() {
      return {};
    }
    receiveOutput(text) {
      log.push(["output", text]);
    }
    receiveResult(value) {
      log.push(["result", value]);
      settle();
    }
    receiveError(error) {
      log.push(["error", error.errorType, error.message]);
      settle();
    }
  }

  const conduit = new Conduit(link, true);
  const host = conduit.registerPlugin(Host);
  try {
    await conduit.ready;
    host.startEvaluator("main.c");
    await settled;
    return log;
  } finally {
    await worker.terminate();
  }
}

describe("the Conductor evaluator bundle", () => {
  test("sends each print as output and main's value as the result", async () => {
    const log = await evaluate(
      "#include <source_stdlib>\nint main() { print_int(1); print_int(2); return 3; }",
    );
    expect(log.slice(0, 3)).toEqual([
      ["output", "1"],
      ["output", "2"],
      ["result", 3],
    ]);
  });

  test("runs the math and utility libraries", async () => {
    const log = await evaluate(
      '#include <source_stdlib>\n#include <math>\n#include <utility>\nint main() { print_double(sqrt(16.0)); return atoi("41") + 1; }',
    );
    expect(log.slice(0, 2)).toEqual([
      ["output", "4.000000"],
      ["result", 42],
    ]);
  });

  test("lets a library call back into the program", async () => {
    const source = readFileSync(
      path.resolve("test/samples/stdlib/qsort_1.c"),
      "utf-8",
    );
    const log = await evaluate(source);
    expect(log.filter(([kind]) => kind === "output").map(([, text]) => text)).toEqual(
      ["-743", "-2", "0", "2", "4", "99"],
    );
  });

  test("reports a program that does not compile", async () => {
    const [first] = await evaluate("int main() { return x; }");
    expect(first[0]).toBe("error");
    expect(first[2]).toContain("x");
  });

  test.each([
    [
      "#include <source_stdlib>\nint main() { int a = 0; print_int(1 / a); }",
      "divide by zero",
    ],
    [
      "#include <source_stdlib>\nint main() { print_int(prompt_int()); }",
      "Reading input is not supported",
    ],
    ["#include <pix_n_flix>\nint main() {}", "Not available here: #include <pix_n_flix>"],
  ])("reports an error for %s", async (source, message) => {
    const [first] = await evaluate(source);
    expect(first[0]).toBe("error");
    expect(first[2]).toContain(message);
  });
});
