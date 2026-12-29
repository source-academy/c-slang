import { describe, expect, test } from "@jest/globals";
import { compile, runWasm } from "../dist/index.js";

const run = async (source) => {
  const result = await compile(source);
  if (result.status === "failure") throw new Error(result.errorMessage);
  const output = [];
  const exitCode = await runWasm(
    result.wasm,
    result.dataSegmentSize,
    result.functionTableSize,
    result.importedModules,
    { printFunction: (text) => output.push(text) },
  );
  return { exitCode, output };
};

const GLOBALS = "#include <source_stdlib>\nint g[10000];\n";

describe("frames larger than a page of memory", () => {
  test.each([
    [
      "in main",
      "int main() { int a[20000]; g[9999] = 7; for (int i = 0; i < 20000; i++) a[i] = 1; print_int(g[9999]); return a[19999]; }",
      { exitCode: 1, output: ["7"] },
    ],
    [
      "in a called function",
      "int f() { int a[20000]; a[0] = 5; return a[0]; } int main() { int keep = 42; int r = f(); print_int(keep); return r; }",
      { exitCode: 5, output: ["42"] },
    ],
    [
      "through recursion",
      "int f(int n) { int a[2000]; a[1999] = n; if (n == 0) return 0; int r = f(n - 1); return r + a[1999] - n + 1; } int main() { int keep = 42; int r = f(40); print_int(keep); return r; }",
      { exitCode: 40, output: ["42"] },
    ],
  ])("leave globals and locals intact %s", async (_, body, expected) => {
    expect(await run(GLOBALS + body)).toEqual(expected);
  });

  test("still stops a recursion that never ends", async () => {
    await expect(
      run("int f(int n) { int a[1000]; a[0] = n; return f(n + 1) + a[0]; } int main() { return f(0); }"),
    ).rejects.toThrow();
  });
});
