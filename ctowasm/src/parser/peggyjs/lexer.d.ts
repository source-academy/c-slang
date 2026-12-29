import { Position } from "~src/parser/c-ast/misc";

declare const lexer: {
  parse(input: string): string;
  falseNewlinePositions: number[];
  tokenPositions: Map<number, Position>;
};
export default lexer;
