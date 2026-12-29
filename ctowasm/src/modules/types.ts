import { ForeignObjectRegistry } from "~src/modules/foreignObjectRegistry";
import {
  FloatDataType,
  IntegerDataType,
  PointerCDataType,
} from "~src/common/types";
import { ModulesGlobalConfig, SharedWasmGlobalVariables } from "~src/modules";
import { MemoryBlock } from "~src/modules/source_stdlib/memory";
import { FunctionDataType, StructDataType } from "~src/parser/c-ast/dataTypes";

// Configuration parameters for WasmModuleImports object

export interface ImportedModulesGlobalConfig {
  printFunction?: (str: string) => void; // the print function to use for printing to "stdout"
  externalFunctions?: { [functionName: string]: Function };
}
// Defines the signature of a wasm imported function

export interface ModuleFunction {
  parentImportedObject: string; // parent imported object
  functionType: FunctionDataType;
  // eslint-disable-next-line
  jsFunction: Function; // the actual JS function that is called
}

/**
 * Base class for all Modules.
 */
export abstract class Module {
  memory: WebAssembly.Memory;
  functionTable: WebAssembly.Table;
  config: ModulesGlobalConfig;
  freeList: MemoryBlock[];
  allocatedBlocks: Map<number, number>; // allocated memory blocks <address, size>
  sharedWasmGlobalVariables: SharedWasmGlobalVariables;
  objectReferenceRegistry: ForeignObjectRegistry;
  instantiate?: () => Promise<void>; // any instantiation of the module that must be done before use
  abstract moduleDeclaredStructs: StructDataType[];
  abstract moduleFunctions: Record<string, ModuleFunction>; // all the functions within this module

  constructor(
    memory: WebAssembly.Memory,
    functionTable: WebAssembly.Table,
    allocatedBlocks: Map<number, number>,
    freeList: MemoryBlock[],
    objectReferenceRegistry: ForeignObjectRegistry,
    config: ModulesGlobalConfig,
    sharedWasmGlobalVariables: SharedWasmGlobalVariables,
  ) {
    this.memory = memory;
    this.functionTable = functionTable;
    this.allocatedBlocks = allocatedBlocks;
    this.freeList = freeList;
    this.objectReferenceRegistry = objectReferenceRegistry;
    this.config = config;
    this.sharedWasmGlobalVariables = sharedWasmGlobalVariables;
  }

  /**
   * Print to "stdout" by calling the printFunction defined in config.
   */
  print(str: string) {
    this.config.printFunction(str);
  }
}

export type StackFrameArg = IntegerStackFrameArg | FloatStackFrameArg;

/**
 * Represents a stack frame argument to be placed on a stack frame.
 */
interface IntegerStackFrameArg {
  value: bigint;
  type: IntegerDataType | PointerCDataType;
}

/**
 * Represents a stack frame argument to be placed on a stack frame.
 */
interface FloatStackFrameArg {
  value: number;
  type: FloatDataType;
}
