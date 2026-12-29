/* eslint-env node */
module.exports = {
  extends: [
    "eslint:recommended",
    "plugin:@typescript-eslint/recommended",
    "prettier",
  ],
  parser: "@typescript-eslint/parser",
  plugins: ["@typescript-eslint"],
  root: true,
  env: {
    node: true,
  },
  ignorePatterns: ["cparser.js", "src/*.js", "src/*.cjs", "dist", ".conductor-test-bundle.mjs"],
};
