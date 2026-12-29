import { load } from "js-yaml";
import { readFileSync } from "fs";
import cviz from "../src/index";
import { assert } from "chai";
import { describe, it } from "mocha";
import "../src/types";
import "./const";
import "./union";
import "./floating-representation";
import "./floating-literals";
import "./floating-arithmetic";
import "./floating-conversions";
import "./floating-updates";
import "./floating-display";
import "./member-access";
import "./preprocessor-lexer";
import "./preprocessor-macros";
import "./preprocessor-include";
import "./preprocessor-conditionals";
import "./preprocessor-predefined";
import "./preprocessor-integration";
import "./predefined-rendering";
import "./sizeof-resolution";
import "./integer-conversions";
import "./constant-expressions";
import "./constant-enum-case";
import "./memory-errors";
import "./b1-string-rejections";
import "./b1-string-metadata";
import "./b3-stack-overflow";
import "./b3-fault-messages";
import "./b3-pointer-provenance";
import "./storage-ranges-lookup";
import "./builtin-text-entries";
import "./b4-notes-channel";
import "./b4-conversion-notes";
import "./b4-string-identity";
import "./b4-order-notes";
import "./b4-order-rejections";
import "./b4-static-unsequenced";
import "./binary-chain-spans";
import { Endianness } from "../src/config";

const TEST_FOLDER_PATH = "./test/";

interface TestCase {
  in?: string;
  out?: string;
  stdout?: string;
  desc?: string;
  fail?: boolean;
  endianness?: Endianness;
}

interface TestSuite {
  file: string;
  desc?: string;
  cases: TestCase[];
}

interface TestList {
  [testName: string]: TestSuite;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
(BigInt.prototype as any).toJSON = function () {
  return this.toString();
};

const tests = load(
  readFileSync(TEST_FOLDER_PATH + "test.yaml", "utf-8"),
) as TestList;

const execute = (source: string, endianness: Endianness = "little"): { exitCode: number; stdout: string } => {
  const rt = cviz.run(source, { endianness })
  while (rt.exitCode === undefined) rt.next();
  return { exitCode: rt.exitCode, stdout: rt.stdout };
}

const run = (source: string): number => execute(source).exitCode;

const runForStdout = (source: string): string => execute(source).stdout;

for (const [testName, testSuite] of Object.entries(tests)) {
  describe(testName, () => {
    const source = readFileSync(TEST_FOLDER_PATH + testSuite.file, "utf-8");

    for (let i = 0; i < testSuite.cases.length; i++) {
      const testCase = testSuite.cases[i];
      const expectedOutput = testCase.out;
      const toFail = testCase.fail === true;
      let caseName = "Case " + i;
      if (testCase.desc) caseName += " (" + testCase.desc + ")";

      it(caseName, () => {
        if (toFail) {
          assert.throws(() => execute(source, testCase.endianness), Error)
        } else {
          const result = execute(source, testCase.endianness);
          assert.equal(result.exitCode.toString(), expectedOutput);
          if (testCase.stdout !== undefined)
            assert.equal(result.stdout, testCase.stdout);
        }
      });
    }
  });
}

describe("incomplete array rejection reasons", () => {
  for (const [source, reason] of [
    ["int main() { int a[]; return 0; }", /array size missing/],
    [
      "int main() { int a[2][] = {{1}, {2}}; return 0; }",
      /cannot construct array from incomplete type/,
    ],
    [
      "int main() { return sizeof(int []); }",
      /sizeof operator requires complete object type/,
    ],
    [
      "int main() { int a[] = 7; return 0; }",
      /array initializer requires a brace-enclosed list or string literal/,
    ],
  ] as const) {
    it(source, () => assert.throws(() => run(source), reason));
  }
});

describe("enum rejection reasons", () => {
  for (const [file, reason] of [
    ["enum-duplicate.c", /redeclaration of identifier FIRST/],
    ["enum-tag-collision.c", /tag Shared/],
    ["enum-out-of-range.c", /enumerator .*out of int range/],
    ["enum-not-modifiable.c", /require a modifiable lvalue/],
  ] as const) {
    it(file, () => {
      const source = readFileSync(TEST_FOLDER_PATH + file, "utf-8");
      assert.throws(() => run(source), reason);
    });
  }
});

describe("string literal concatenation rejection reasons", () => {
  for (const [file, reason] of [
    [
      "string-literal-concat-encoding-prefix-rejected.c",
      /encoding prefixes for string literal/,
    ],
  ] as const) {
    it(file, () => {
      const source = readFileSync(TEST_FOLDER_PATH + file, "utf-8");
      assert.throws(() => run(source), reason);
    });
  }
});

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const findNode = (obj: any, pred: (n: any) => boolean): any => {
  if (obj === null || typeof obj !== "object") return undefined;
  if (typeof obj.type === "string" && pred(obj)) return obj;
  for (const key of Object.keys(obj)) {
    const found = findNode(obj[key], pred);
    if (found !== undefined) return found;
  }
  return undefined;
};

describe("postfix expression position tracking", () => {
  it("a chained subscript's inner sub-expression gets its own start/end/src, not the outer chain's", () => {
    const source = `int arr[2][5];\n\nint main() {\n  arr[1][2] = 99;\n  return 0;\n}\n`;
    const typed = cviz.typeCheck(cviz.parseProgram(source));

    const outer = findNode(
      typed,
      (n) => n.type === "PostfixExpression" && n.expr?.type === "PostfixExpression",
    );
    assert.exists(outer, "expected to find a chained (2-op) postfix expression");

    const inner = outer.expr;
    assert.equal(outer.src.trim(), "arr[1][2]");
    assert.equal(inner.src.trim(), "arr[1]");
    assert.isBelow(inner.end.offset, outer.end.offset);
    assert.equal(inner.start.offset, outer.start.offset);
  });
});

describe("print renders a char* as its string content, not its address", () => {
  it("a string literal argument", () => {
    assert.equal(
      runForStdout(`int main() { print("hi"); return 0; }`),
      '"hi"\n',
    );
  });

  it("a char* variable holding the same literal", () => {
    assert.equal(
      runForStdout(`int main() { char *p = "hi"; print(p); return 0; }`),
      '"hi"\n',
    );
  });

  it("a NULL char* still prints NULL, not an empty string or a crash", () => {
    assert.equal(
      runForStdout(`int main() { char *p = 0; print(p); return 0; }`),
      "NULL\n",
    );
  });

  it("a non-char pointer still prints its address, unaffected by this fix", () => {
    const out = runForStdout(
      `int main() { int x = 5; int *p = &x; print(p); return 0; }`,
    );
    assert.match(out, /^0x[0-9A-F]+\n$/);
  });

  it("byte content, not source text, is what gets walked - an escape sequence renders as its actual character", () => {
    assert.equal(
      runForStdout(`int main() { print("a\\nb"); return 0; }`),
      '"a\\nb"\n',
    );
  });
});

describe("void expressions as a for loop's update", () => {
  for (const update of ["(void)i++", "f(&i)", "(void)0, (void)i++"]) {
    it(update, () => {
      const source = `void f(int *p) { (*p)++; }
int main() { int i = 0; for (; i < 2; ${update}) {} return i; }`;
      assert.equal(run(source), 2);
    });
  }
});

describe("locals in a block inside an unbraced body", () => {
  const block = "{ int x = 3; n += x; }";
  for (const statement of [
    `if (1) if (1) ${block}`,
    `if (0) {} else if (1) ${block}`,
    `if (0) {} else for (int i = 0; i < 1; i++) ${block}`,
    `while (n == 0) if (1) ${block}`,
    `do if (1) ${block} while (n == 0);`,
    `for (int i = 0; i < 1; i++) if (1) ${block}`,
    `for (int i = 0; i < 1; i++) for (int j = 0; j < 1; j++) ${block}`,
    `switch (0) { case 0: if (1) ${block} }`,
  ]) {
    it(statement, () => {
      assert.equal(run(`int main() { int n = 0; ${statement} return n; }`), 3);
    });
  }
});

describe("adjacent punctuators around an empty macro", () => {
  for (const [expression, value] of [
    ["x+EMPTY+2", 3],
    ["x-EMPTY-2", 3],
    ["x+EMPTY+EMPTY+2", 3],
    ["4/EMPTY*&x", 4],
  ] as const) {
    it(expression, () => {
      const source = `#define EMPTY
int main() { int x = 1; return ${expression}; }`;
      assert.equal(run(source), value);
    });
  }
});

it("does not glue two < around an empty macro into a shift", () => {
  assert.throws(() => run("#define EMPTY\nint main() { return 1<EMPTY<2; }"));
});

describe("operands a #if condition does not evaluate", () => {
  for (const [condition, value] of [
    ["0 && (1 / 0)", 0],
    ["1 || (1 % 0)", 1],
    ["1 ? 1 : (1 / 0)", 1],
    ["0 ? (1 / 0) : 0", 0],
    ["0 && (0 || 1 / 0)", 0],
  ] as const) {
    it(condition, () => {
      const source = `#if ${condition}
int main() { return 1; }
#else
int main() { return 0; }
#endif`;
      assert.equal(run(source), value);
    });
  }
  it("still rejects a division by zero that is evaluated", () => {
    assert.throws(
      () => run("#if (0 && 1) || 1 / 0\n#endif\nint main() { return 0; }"),
      /division by zero/,
    );
  });
});

describe("casting a void expression to void", () => {
  for (const expression of ["(void)(void)0", "(void)f()", "(void)(void)f()"]) {
    it(expression, () => {
      assert.equal(run(`void f() {} int main() { ${expression}; return 0; }`), 0);
    });
  }
});

describe("C identifiers that are property names in JavaScript", () => {
  for (const name of ["toString", "constructor", "hasOwnProperty", "valueOf", "__proto__"]) {
    it(name, () => {
      for (const source of [
        `int main() { int ${name} = 1; return ${name}; }`,
        `int ${name}() { return 1; } int main() { return ${name}(); }`,
        `typedef int ${name}; int main() { ${name} v = 1; return v; }`,
        `struct ${name} { int ${name}; }; int main() { struct ${name} v; v.${name} = 1; return v.${name}; }`,
        `enum { ${name} = 1 }; int main() { return ${name}; }`,
        `#define ${name} 1\nint main() { return ${name}; }`,
      ])
        assert.equal(run(source), 1, source);
    });
  }
});

describe("freeing a null pointer", () => {
  it("does nothing", () => {
    assert.equal(run("int main() { free((void *)0); return 0; }"), 0);
  });
});

describe("global initializers", () => {
  it("can take the address of a function defined later", () => {
    const source =
      "int f(void); int (*p)(void) = f; int f(void) { return 3; } int main(void) { return p(); }";
    assert.equal(run(source), 3);
  });
});

describe("token pasting with empty arguments", () => {
  for (const [source, value] of [
    ["#define P(a,b) 1 + a ## b\nint main() { return P(,2); }", 3],
    ["#define P(a,b) 1 + a ## b\nint main() { return P(2,); }", 3],
    ["#define P(a,b) 1 a ## b\nint main() { return P(,) + 2; }", 3],
    ["#define P(a,b,c) 1 + a ## b ## c\nint main() { return P(,,2); }", 3],
    ["#define P(a,b,c) 1 + a ## b ## c\nint main() { return P(1,,2); }", 13],
    ["#define P(a) 1 + a ## 2\nint main() { return P(); }", 3],
  ] as const) {
    it(source, () => assert.equal(run(source), value));
  }
});

describe("signed and unsigned operands in a #if condition", () => {
  for (const [condition, value] of [
    ["-1 < 1U", 0],
    ["-1 > 0U", 1],
    ["-1 < 1", 1],
    ["0U - 1 > 0", 1],
    ["~0U == 0xffffffffffffffff", 1],
    ["0xffffffffffffffff > 0", 1],
    ["-1 / 2U > 1", 1],
    ["(1 ? -1 : 0U) > 0", 1],
    ["(-1 >> 1) < 0", 1],
    ["(-1 < 1U) == 0 && !0U - 2 < 0", 1],
  ] as const) {
    it(condition, () => {
      const source = `#if ${condition}
int main() { return 1; }
#else
int main() { return 0; }
#endif`;
      assert.equal(run(source), value);
    });
  }
});

describe("calling a function whose name a local variable shadows", () => {
  for (const call of ["(*p)()", "p()", "(**p)()"]) {
    it(call, () => {
      const source = `int f(void) { return 3; }
int main(void) { int (*p)(void) = f; int f = 1; return ${call}; }`;
      assert.equal(run(source), 3);
    });
  }
});

describe("a function declared again inside a block", () => {
  it("hides a local variable of the same name", () => {
    const source =
      "int f(void) { return 3; } int main(void) { int f = 1; { int f(void); return f(); } }";
    assert.equal(run(source), 3);
  });
  it("can be defined after its caller", () => {
    const source =
      "int main(void) { int f = 1; { int f(void); return f(); } } int f(void) { return 3; }";
    assert.equal(run(source), 3);
  });
});

describe("escape sequences", () => {
  for (const [expression, value] of [
    ["'\\a'", 7],
    ["'\\b' + '\\f' + '\\v'", 31],
    ["'\\n' + '\\t' + '\\r'", 32],
    ["'\\\\' + '\\'' + '\\\"' + '\\?'", 228],
    ["'\\0'", 0],
    ["'\\101'", 65],
    ["'\\x1'", 1],
    ["'\\x41'", 65],
    ["'\\x000041'", 65],
    ['"\\x000041"[0]', 65],
    ["'\\u00e9'", 233],
    ["'\\U000000e9'", 233],
  ] as const) {
    it(expression, () => assert.equal(run(`int main() { return ${expression}; }`), value));
  }
  it("rejects a hexadecimal escape too large for a char", () => {
    assert.throws(() => run("int main() { return '\\x100'; }"));
  });
  it("stores a byte above 127 in a string literal", () => {
    const source = `int main(void) { unsigned char *p = (unsigned char *)"\\xff";
char a[] = "\\200"; unsigned char b[2] = "\\xfe";
return p[0] == 255 && (unsigned char)a[0] == 128 && b[0] == 254; }`;
    assert.equal(run(source), 1);
  });
});

describe("arrays and functions as controlling expressions", () => {
  for (const body of [
    'if ("x") return 3; return 0;',
    'return "x" ? 3 : 0;',
    'int a[1]; while (a) return 3; return 0;',
    'for (; f;) return 3; return 0;',
    'do {} while (!"x"); return 3;',
    'int n = 0; do n++; while (f && n < 3); return n;',
    'return !f ? 0 : 3;',
  ]) {
    it(body, () => {
      assert.equal(run(`void f(void) {} int main(void) { ${body} }`), 3);
    });
  }
});

describe("declarations that a switch jumps over", () => {
  for (const body of [
    "switch (1) { int x; case 1: x = 3; return x; } return 0;",
    "switch (1) { int x = 9; case 1: x = 3; return x; } return 0;",
    "switch (2) { case 1:; int x; case 2: x = 3; return x; } return 0;",
    "switch (1) { int a[2], y; default: a[1] = 1; y = 2; return a[1] + y; } return 0;",
    "int x = 3; switch (0) { int x; case 1: break; } return x;",
  ]) {
    it(body, () => assert.equal(run(`int main(void) { ${body} }`), 3));
  }
  it("does not run a skipped initializer", () => {
    assert.notEqual(
      run("int main(void) { switch (1) { int x = 9; case 1: return x; } }"),
      9,
    );
  });
});

describe("null pointer constants", () => {
  for (const zero of ["0", "(0)", "1 - 1", "0L", "'\\0'", "sizeof(int) - 4", "(void *)0"]) {
    it(zero, () => {
      assert.equal(
        run(`int main(void) { int *p = ${zero}; int *q; q = ${zero}; return !p && !q; }`),
        1,
      );
    });
  }
  for (const source of [
    "int main(void) { int z = 0; int *p = z; return 0; }",
    "int main(void) { int *p = 1 - 0; return 0; }",
  ]) {
    it("rejects " + source, () => assert.throws(() => run(source)));
  }
});
