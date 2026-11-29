// core-boundary rules (research §8, layer 1; FR-003; constitution Principle II).
// Modules under packages/core/ must not depend on React, React Native, Expo, Node built-ins, or
// anything outside packages/core/. The only npm dependency core may use is fast-png.
// Test files (*.test.ts) are excluded: they run only in Jest under Node.
const PLATFORM =
  '^node_modules/(react|react-native|expo|expo-[^/]+|@expo/[^/]+|react-native-[^/]+|@react-native[^/]*/[^/]+)(/|$)';
const FROM_CORE = { path: '^packages/core/', pathNot: '\.test\.ts$' };

module.exports = {
  forbidden: [
    {
      name: 'core-no-platform',
      comment: 'core must stay platform-free: no React, React Native or Expo imports',
      severity: 'error',
      from: FROM_CORE,
      to: { path: PLATFORM },
    },
    {
      name: 'core-no-platform-unresolved',
      comment: 'core must stay platform-free: no React, React Native or Expo imports (even unresolvable ones)',
      severity: 'error',
      from: FROM_CORE,
      to: { couldNotResolve: true, path: '^(react|react-native|expo|expo-|@expo/|react-native-|@react-native)' },
    },
    {
      name: 'core-no-node-builtins',
      comment: 'core must run on React Native too: no Node built-ins (node:*, fs, path, ...)',
      severity: 'error',
      from: FROM_CORE,
      to: { dependencyTypes: ['core'] },
    },
    {
      name: 'core-no-outside',
      comment: 'core must not import files outside packages/core/',
      severity: 'error',
      from: FROM_CORE,
      to: { pathNot: '^(packages/core/|node_modules/)', dependencyTypesNot: ['core'] },
    },
    {
      name: 'core-only-declared-npm',
      comment: 'the only npm package core may use is fast-png',
      severity: 'error',
      from: FROM_CORE,
      to: { path: '^node_modules/', pathNot: '^node_modules/fast-png/' },
    },
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    exclude: { path: '(\.test\.ts$|^packages/core/build/)' },
    tsPreCompilationDeps: true,
    tsConfig: { fileName: 'packages/core/tsconfig.json' },
    enhancedResolveOptions: {
      extensions: ['.ts', '.tsx', '.js', '.mjs', '.cjs', '.json'],
      exportsFields: ['exports'],
      conditionNames: ['import', 'require', 'node', 'default', 'types'],
      mainFields: ['module', 'main', 'types'],
    },
  },
};
