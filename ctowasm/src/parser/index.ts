import ModuleRepository from "~src/modules";
import { CAstRoot } from "~src/parser/c-ast/core";
import {
  ParserCompilationErrors,
  generateCompilationWarningMessage,
} from "~src/errors";

import preprocessor from "~src/parser/peggyjs/preprocessor"
import lexer from "~src/parser/peggyjs/lexer"
import parser from "~src/parser/peggyjs/parser"
import { Position } from "~src/parser/c-ast/misc";


export interface ParserOutput {
  cAstRoot: CAstRoot;
  warnings: string[];
}

export default function parse(
  sourceCode: string,
  moduleRepository: ModuleRepository,
) {
  try {
    parser.moduleRepository = moduleRepository; // make moduleRepository available to parser object
    const preprocessedOutput = preprocessor.parse(sourceCode);
    lexer.falseNewlinePositions = preprocessor.falseNewlinePositions;
    const lexedOutput = lexer.parse(preprocessedOutput);
    parser.tokenPositions = lexer.tokenPositions;

    try {
      const { rootNode, compilationErrors, warnings } =
        parser.parse(lexedOutput);

      if (compilationErrors.length > 0) {
        // this handles any errors that were detected but didnt stop parsing
        throw new ParserCompilationErrors(
          sourceCode,
          compilationErrors as { message: string; position: Position }[],
        );
      }
      return {
        cAstRoot: rootNode,
        warnings: warnings.map((w: { message: string; position: Position }) =>
          generateCompilationWarningMessage(w.message, sourceCode, w.position),
        ),
      };
    } catch (e) {
      // catch syntax errors detected by peggy js
      // or any error that required immediately ending of parsing
      if ("location" in (e as object)) {
        const { message, location } = e as {
          message: string;
          location: Position;
        };
        // parser locations from syntax errors (or any thrown immediate errors) need to be adjusted
        if (!lexer.tokenPositions.has(location.start.offset)) {
          // in case the location was a artificial whitespace separating tokens
          throw new ParserCompilationErrors(sourceCode, [
            {
              message: "syntax error in program",
              position: {
                start: { offset: 0, line: 0, column: 0 },
                end: { offset: 0, line: 0, column: 0 },
              },
            },
          ]);
        }
        const adjustedLocation = {
          start: lexer.tokenPositions.get(location.start.offset)!.start,
          end: lexer.tokenPositions.get(
            Math.max(location.start.offset, location.end.offset - 1),
          )!.end,
        };
        throw new ParserCompilationErrors(sourceCode, [
          { message, position: adjustedLocation },
        ]);
      }
      throw e;
    }
  } catch (e) {
    // catch any other errors
    if (
      !(e instanceof ParserCompilationErrors) &&
      "location" in (e as object)
    ) {
      const { message, location } = e as {
        message: string;
        location: Position;
      };
      throw new ParserCompilationErrors(sourceCode, [
        { message, position: location },
      ]);
    }
    throw e;
  }
}
