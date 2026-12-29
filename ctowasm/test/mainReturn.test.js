import { describe, expect, test } from "@jest/globals";
import { compile, runWasm } from "../dist/index.js";

const run = async (source) => {
  const result = await compile(source);
  if (result.status === "failure") throw new Error(result.errorMessage);
  const { wasm, dataSegmentSize, functionTableSize, importedModules } = result;
  const output = [];
  const exitCode = await runWasm(
    wasm,
    dataSegmentSize,
    functionTableSize,
    importedModules,
    { printFunction: (text) => output.push(text) },
  );
  return { exitCode, output };
};

describe("a value returned by main", () => {
  test.each([
    ["int main() { return 0; }", 0],
    ["int main() { return 7; }", 7],
    ["int main() { return -1; }", -1],
    ["int main() { int a[3] = {1, 2, 3}; return a[0] + a[2]; }", 4],
    ["int f(int x) { return x * 2; } int main() { return f(21); }", 42],
  ])("is the exit code of %s", async (source, expected) => {
    expect((await run(source)).exitCode).toBe(expected);
  });

  test("is 0 when main does not return one", async () => {
    const { exitCode, output } = await run(
      "#include <source_stdlib>\nint main() { int x = 5; print_int(x); }",
    );
    expect(exitCode).toBe(0);
    expect(output).toEqual(["5"]);
  });
});
