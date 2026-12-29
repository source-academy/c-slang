declare const preprocessor: {
  parse(input: string): string;
  falseNewlinePositions: number[];
};
export default preprocessor;
