// @ts-check
const tseslint = require("@typescript-eslint/eslint-plugin");
const tsParser = require("@typescript-eslint/parser");
const path = require("path");

module.exports = [
  {
    ignores: ["out/**", "dist/**", "**/*.d.ts", ".vscode-test/**"],
  },
  {
    files: ["**/*.ts"],
    languageOptions: {
      parser: tsParser,
      parserOptions: {
        ecmaVersion: 2020,
        sourceType: "module",
        project: "./tsconfig.json",
        tsconfigRootDir: __dirname,
      },
    },
    plugins: {
      "@typescript-eslint": tseslint,
    },
    rules: {
      "@typescript-eslint/naming-convention": "off",
      "@typescript-eslint/only-throw-error": "warn",
      curly: "warn",
      eqeqeq: "warn",
      semi: "warn",
    },
  },
];

