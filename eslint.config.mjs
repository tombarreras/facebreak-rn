// ESLint flat config (research §8, layer 2).
import { createRequire } from 'node:module';
import tseslint from 'typescript-eslint';

const require = createRequire(import.meta.url);
const expoConfig = require('eslint-config-expo/flat');
// 008 FR-031: the local plugin with facebreak/no-literal-ui-text (contracts/checks.md § Lint rule).
const facebreakPlugin = require('./eslint-rules/index.js');

const CORE_FORBIDDEN_PATTERNS = [
  {
    group: ['react', 'react/*', 'react-native', 'react-native/*', 'expo', 'expo/*', 'expo-*', '@expo/*', 'react-native-*', '@react-native*', '@react-native*/**'],
    message: '@facebreak/core must stay platform-free (constitution Principle II). Move platform code to src/adapters/.',
  },
  {
    group: ['../../../*', '../../../../*', '../../../../../*'],
    message: '@facebreak/core must not import files outside packages/core/.',
  },
];

export default tseslint.config(
  {
    ignores: [
      'android/**',
      'ios/**',
      // Native sources and build output of local Expo modules; their TypeScript (modules/*/index.ts)
      // is linted with the app project (tsconfig.json includes modules/).
      'modules/*/android/**',
      'modules/*/ios/**',
      'artifacts/**',
      'node_modules/**',
      '**/*.generated.ts',
      'packages/core/build/**',
      '.expo/**',
      'coverage/**',
      '**/__fixtures__/**',
      '.specify/**',
      '.claude/**',
      'specs/**',
    ],
  },
  ...expoConfig,
  {
    // eslint-plugin-react 7.37 cannot auto-detect the React version under ESLint 10.
    settings: {
      react: { version: '19.3' },
      // The bundled TypeScript import resolver does not load under ESLint 10; TypeScript itself
      // checks module resolution for every .ts(x) file (typecheck).
      'import/resolver': { node: { extensions: ['.js', '.cjs', '.mjs', '.ts', '.tsx', '.json'] } },
    },
    // eslint-config-expo's import plugin looks for eslint-import-resolver-typescript, which is only
    // nested inside eslint-config-expo and cannot be added at the root (its peer range stops at
    // ESLint 9). The rules that need module resolution are off; `tsc -b` (the typecheck check)
    // already fails on unresolved imports, missing exports and duplicate exports.
    rules: {
      'import/no-unresolved': 'off',
      'import/namespace': 'off',
      'import/export': 'off',
      'import/named': 'off',
      'import/default': 'off',
      'import/no-duplicates': 'off',
      'import/no-named-as-default': 'off',
      'import/no-named-as-default-member': 'off',
    },
  },
  {
    files: ['**/*.ts', '**/*.tsx'],
    extends: [...tseslint.configs.recommendedTypeChecked],
    languageOptions: {
      parserOptions: {
        project: ['./tsconfig.json', './packages/core/tsconfig.json', './scripts/tsconfig.json'],
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      'no-unused-vars': 'off',
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
    },
  },
  {
    files: ['**/*.js', '**/*.cjs', '**/*.mjs'],
    rules: {
      'no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
    },
  },
  {
    files: ['packages/core/**/*.ts'],
    ignores: ['packages/core/**/*.test.ts'],
    rules: {
      'no-restricted-imports': ['error', { patterns: CORE_FORBIDDEN_PATTERNS }],
    },
  },
  {
    // 008 FR-031: user-visible text comes from the catalogue. Test-only code and tests are exempt.
    files: ['app/**/*.tsx', 'src/**/*.tsx'],
    ignores: ['src/testing/**', '**/*.test.tsx', '**/test-support/**'],
    plugins: { facebreak: facebreakPlugin },
    rules: {
      'facebreak/no-literal-ui-text': 'error',
    },
  },
);
