import tseslint from "@typescript-eslint/eslint-plugin";
import tsparser from "@typescript-eslint/parser";

export default [
  {
    files: ["src/**/*.ts", "test/**/*.ts", "bench/**/*.ts"],
    languageOptions: {
      parser: tsparser,
      parserOptions: {
        ecmaVersion: 2022,
        sourceType: "module",
        project: "./tsconfig.json"
      }
    },
    plugins: { "@typescript-eslint": tseslint },
    rules: {
      "@typescript-eslint/no-explicit-any": "error",
      "@typescript-eslint/explicit-module-boundary-types": "error",
      "@typescript-eslint/consistent-type-imports": ["error", { prefer: "type-imports" }],
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_" }],
      "no-console": ["error", { allow: ["error"] }],
      "no-restricted-imports": [
        "error",
        {
          paths: [
            { name: "node:http", message: "Node-specific HTTP APIs are forbidden. Use fetch." },
            { name: "node:https", message: "Node-specific HTTP APIs are forbidden. Use fetch." },
            { name: "http", message: "Node-specific HTTP APIs are forbidden. Use fetch." },
            { name: "https", message: "Node-specific HTTP APIs are forbidden. Use fetch." }
          ]
        }
      ],
      "no-restricted-syntax": [
        "error",
        {
          selector: "CallExpression[callee.object.name='XMLHttpRequest']",
          message: "XHR is not supported. Use fetch."
        }
      ]
    }
  },
  {
    files: ["src/retry/**/*.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["../fetchy", "../body", "../headers", "../hooks", "../timeout", "../url"],
              message: "Retry module may only share public types and response-promise internals."
            }
          ]
        }
      ]
    }
  },
  {
    files: ["src/sse/**/*.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["../fetchy", "../body", "../headers", "../hooks", "../response-promise", "../timeout", "../url"],
              message: "SSE module must not import from core internals."
            }
          ]
        }
      ]
    }
  },
  {
    files: ["test/**/*.ts", "bench/**/*.ts"],
    rules: {
      "@typescript-eslint/no-explicit-any": "off",
      "no-restricted-syntax": "off"
    }
  },
  {
    ignores: ["dist", "node_modules", "examples", "coverage"]
  }
];
