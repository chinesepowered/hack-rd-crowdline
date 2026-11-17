import { defineConfig } from 'eslint/config';
import globals from 'globals';
import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';

const typedProject = (files, project, extraGlobals) => ({
  extends: [js.configs.recommended, ...tseslint.configs.recommended],
  files,
  languageOptions: {
    ecmaVersion: 2023,
    globals: extraGlobals,
    parserOptions: {
      project: [project],
      tsconfigRootDir: import.meta.dirname,
    },
  },
});

export default defineConfig([
  tseslint.configs.recommended,
  typedProject(
    ['src/server/**/*.{ts,tsx}'],
    './tools/tsconfig.server.json',
    globals.node
  ),
  typedProject(
    ['src/shared/**/*.{ts,tsx}'],
    './tools/tsconfig.shared.json',
    globals.browser
  ),
  {
    ...typedProject(
      ['src/client/**/*.{ts,tsx}'],
      './tools/tsconfig.client.json',
      globals.browser
    ),
    plugins: {
      'react-hooks': reactHooks,
      'react-refresh': reactRefresh,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      'react-refresh/only-export-components': [
        'warn',
        { allowConstantExport: true },
      ],
    },
  },
  typedProject(
    ['harness/node/**/*.ts'],
    './tools/tsconfig.harness-node.json',
    globals.node
  ),
  {
    ...typedProject(
      ['harness/web/**/*.{ts,tsx}'],
      './tools/tsconfig.harness-web.json',
      globals.browser
    ),
    plugins: { 'react-hooks': reactHooks },
    rules: { ...reactHooks.configs.recommended.rules },
  },
  typedProject(
    ['tests/unit/**/*.ts'],
    './tools/tsconfig.tests.json',
    globals.node
  ),
  typedProject(
    ['tests/e2e/**/*.ts', 'scripts/**/*.ts'],
    './tools/tsconfig.e2e.json',
    { ...globals.node, ...globals.browser }
  ),
  {
    files: ['**/*.{js,mjs,cjs,ts,tsx}'],
    rules: {
      '@typescript-eslint/no-floating-promises': 'error',
      '@typescript-eslint/no-unused-vars': ['off'],
      'no-unused-vars': ['off'],
      // House rule: no type casts. `as const` stays legal.
      '@typescript-eslint/consistent-type-assertions': [
        'error',
        { assertionStyle: 'never' },
      ],
      '@typescript-eslint/no-non-null-assertion': 'error',
    },
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      '**/build/**',
      'eslint.config.js',
      '**/vite.config.ts',
      'vitest.config.ts',
      'playwright.config.ts',
    ],
    languageOptions: {
      parserOptions: {
        tsconfigRootDir: import.meta.dirname,
      },
    },
    plugins: { js },
    extends: ['js/recommended'],
  },
]);
