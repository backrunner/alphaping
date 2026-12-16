import js from "@eslint/js";
import { defineConfig } from "eslint/config";
import svelte from "eslint-plugin-svelte";
import globals from "globals";
import ts from "typescript-eslint";

export default defineConfig([
  {
    ignores: [
      "**/.svelte-kit/**",
      "**/.turbo/**",
      "**/.wrangler/**",
      "**/build/**",
      "**/coverage/**",
      "**/dist/**",
      "**/node_modules/**",
      "**/output/**",
      "**/target/**",
      "**/worker-configuration.d.ts",
      "apps/web/src/worker-env.d.ts",
      "workers/*/src/env.d.ts",
      "workers/*/src/test-env.d.ts",
    ],
  },
  js.configs.recommended,
  ts.configs.recommended,
  svelte.configs.recommended,
  svelte.configs.prettier,
  {
    languageOptions: {
      globals: {
        ...globals.browser,
        ...globals.node,
        ...globals.serviceworker,
      },
    },
  },
  {
    files: ["**/*.svelte", "**/*.svelte.ts", "**/*.svelte.js"],
    languageOptions: {
      parserOptions: {
        extraFileExtensions: [".svelte"],
        parser: ts.parser,
      },
    },
  },
  {
    files: ["**/*.{ts,svelte}"],
    rules: {
      "@typescript-eslint/no-explicit-any": "error",
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_" }],
      "svelte/no-navigation-without-resolve": "off",
      "svelte/require-each-key": "off",
    },
  },
  {
    files: [
      "apps/web/src/routes/(app)/**/*.svelte",
      "apps/web/src/routes/setup/**/*.svelte",
      "apps/web/src/lib/components/{admin,dashboard,entry,incidents,layout,machines,services,ui}/**/*.svelte",
    ],
    rules: {
      "no-restricted-syntax": [
        "error",
        {
          selector: "SvelteElement[kind='html'][name.name=/^(details|summary)$/]",
          message: "Use #lib/components/ui/disclosure.svelte for console disclosures.",
        },
        {
          selector: "SvelteElement[kind='html'][name.name='select']",
          message: "Use #lib/components/ui/select/select.svelte for console selections.",
        },
      ],
    },
  },
  {
    files: ["**/*.{js,mjs}"],
    rules: {
      "no-empty": ["error", { allowEmptyCatch: true }],
    },
  },
]);
