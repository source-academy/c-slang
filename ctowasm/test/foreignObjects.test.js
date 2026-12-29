import { compileAndRun } from "../dist/index.js";
import * as fs from "fs";
import * as path from "path";
import { fileURLToPath } from "url";

const sample = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "samples/module_test_samples/binary_tree_1.c",
);

// Stand-ins for the functions of the Source binary_tree module, which the host of the compiler provides.
const externalFunctions = {
  make_tree: (value, left, right) => [value, left, right],
  entry: (tree) => tree[0],
  left_branch: (tree) => tree[1],
  right_branch: (tree) => tree[2],
};

async function run(source) {
  const output = [];
  const result = await compileAndRun(source, {
    printFunction: (str) => output.push(str),
    externalFunctions,
  });
  // A compilation error is returned, not thrown.
  if (result.status === "failure") {
    throw new Error(result.errorMessage);
  }
  return output;
}

const program = (body) => `
#include <binary_tree>
#include <source_stdlib>

int main() {
${body}
}
`;

const leaf = "make_tree(7, make_empty_tree(), make_empty_tree())";

describe("foreign objects", () => {
  test("the binary_tree sample reaches both branches", async () => {
    expect(await run(fs.readFileSync(sample, "utf-8"))).toEqual([
      "1",
      "2",
      "3",
    ]);
  });

  test("an empty branch is the null pointer", async () => {
    const output = await run(
      program(`  void *tree = ${leaf};
  print_int(!left_branch(tree));
  print_int(!right_branch(tree));`),
    );
    expect(output).toEqual(["1", "1"]);
  });

  test("a subtree has the same reference each time", async () => {
    const output = await run(
      program(`  void *child = ${leaf};
  void *tree = make_tree(1, child, child);
  print_int(left_branch(tree) == child);
  print_int(right_branch(tree) == child);`),
    );
    expect(output).toEqual(["1", "1"]);
  });

  test("a subtree is still reachable after its reference is freed", async () => {
    const output = await run(
      program(`  void *child = ${leaf};
  void *tree = make_tree(1, make_empty_tree(), child);
  free_foreign_object(child);
  print_int(entry(right_branch(tree)));`),
    );
    expect(output).toEqual(["7"]);
  });

  test("references take no heap space", async () => {
    const output = await run(
      program(`  char *before = malloc(1);
  void *tree = ${leaf};
  char *after = malloc(1);
  print_int(after - before);`),
    );
    expect(output).toEqual(["1"]);
  });

  test("freeing the null pointer does nothing", async () => {
    expect(await run(program("  free_foreign_object(0);"))).toEqual([]);
  });

  test.each([
    [
      "use after free_foreign_object",
      `  void *tree = ${leaf};
  free_foreign_object(tree);
  entry(tree);`,
      "has been freed",
    ],
    [
      "freeing twice",
      `  void *tree = ${leaf};
  free_foreign_object(tree);
  free_foreign_object(tree);`,
      "has been freed",
    ],
    [
      "free() on a foreign object",
      `  void *tree = ${leaf};
  free(tree);`,
      "No allocated block",
    ],
    ["the entry of an empty tree", "  entry(make_empty_tree());", "Null pointer"],
  ])("%s is an error", async (_, body, message) => {
    await expect(run(program(body))).rejects.toThrow(message);
  });
});
