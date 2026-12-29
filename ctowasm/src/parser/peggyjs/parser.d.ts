import ModuleRepository from "~src/modules";
import { CAstRoot } from "~src/parser/c-ast/core";
import { Position } from "~src/parser/c-ast/misc";

declare const parser: {
  parse(input: string): {
    rootNode: CAstRoot;
    compilationErrors: { message: string; position: Position }[];
    warnings: { message: string; position: Position }[];
  };
  moduleRepository: ModuleRepository;
  tokenPositions: Map<number, Position>;
};
export default parser;
