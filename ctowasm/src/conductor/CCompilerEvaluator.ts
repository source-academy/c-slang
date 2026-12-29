import {
  ConductorError,
  EvaluatorError,
  EvaluatorRuntimeError,
} from "@sourceacademy/conductor/common";
import { BasicEvaluator } from "@sourceacademy/conductor/runner";

import { compile } from "~src/compiler";
import { runWasm } from "~src/index";
import ModuleRepository, { ModuleName } from "~src/modules";

// The other modules call functions that the host page has to supply.
const SUPPORTED_MODULES: ReadonlySet<ModuleName> = new Set<ModuleName>([
  "source_stdlib",
  "math",
  "utility",
]);

const messageOf = (e: unknown) => (e instanceof Error ? e.message : String(e));

const toRuntimeMessage = (e: unknown) =>
  e instanceof ReferenceError && e.message.includes("prompt")
    ? "Reading input is not supported"
    : messageOf(e);

/**
 * Compiles each chunk to WebAssembly as a whole program and runs it. The result is the value
 * that `main` returns.
 */
export default class CCompilerEvaluator extends BasicEvaluator {
  // Errors are sent here: BasicEvaluator only logs what evaluateChunk throws.
  async evaluateChunk(chunk: string): Promise<number | undefined> {
    let compiled;
    try {
      compiled = await compile(chunk, new ModuleRepository());
    } catch (e) {
      return this.fail(new EvaluatorError(messageOf(e)));
    }
    if (compiled.status === "failure") {
      return this.fail(new EvaluatorError(compiled.errorMessage));
    }
    compiled.warnings.forEach((warning) => this.conductor.sendOutput(warning));

    const unsupported = compiled.importedModules.filter(
      (name) => !SUPPORTED_MODULES.has(name),
    );
    if (unsupported.length > 0) {
      return this.fail(
        new EvaluatorError(
          `Not available here: #include <${unsupported.join(">, <")}>`,
        ),
      );
    }

    try {
      return await runWasm(
        compiled.wasm,
        compiled.dataSegmentSize,
        compiled.functionTableSize,
        compiled.importedModules,
        { printFunction: (text) => this.conductor.sendOutput(text) },
      );
    } catch (e) {
      return this.fail(new EvaluatorRuntimeError(toRuntimeMessage(e)));
    }
  }

  private fail(error: ConductorError): undefined {
    this.conductor.sendError(error);
    return undefined;
  }
}
