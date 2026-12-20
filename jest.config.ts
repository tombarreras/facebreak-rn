import type { Config } from 'jest';

// Four Jest projects (research A-27, A-37):
// - core:    packages/core, plain Node, no React Native preset (research §8, layer 3)
// - app:     src/, jest-expo
// - tooling: scripts/ and tests/ (except tests/golden/, but with tests/golden/display*), plain Node
// - golden:  tests/golden/, plain Node; needs the private assets, so it runs in golden-preflight,
//            not in the unit check (research A-37). The 003 display-text goldens need no assets
//            and gate the unit check, so they run in tooling instead (003 research A-22).
const nodeTransform: NonNullable<Config['transform']> = {
  '^.+\\.[cm]?[jt]sx?$': ['babel-jest', { plugins: ['./scripts/jest/babel-plugin-import-meta.cjs'] }],
};

// fast-png and its iobuffer dependency are published as ES modules only, so Jest must transform them.
const ESM_PACKAGES = ['fast-png', 'iobuffer'];
const nodeIgnore = [`/node_modules/(?!(${ESM_PACKAGES.join('|')})/)`];
// jest-expo's default list, plus the ES-module-only packages above.
const appIgnore = [
  `/node_modules/(?!(.pnpm|react-native|@react-native|@react-native-community|expo|@expo|@expo-google-fonts|react-navigation|@react-navigation|${ESM_PACKAGES.join('|')}))`,
  '/node_modules/react-native-reanimated/plugin/',
  '/node_modules/@react-native/babel-preset/',
];

const config: Config = {
  reporters: [
    'default',
    [
      'jest-junit',
      {
        outputDirectory: 'artifacts/verify/junit',
        outputName: 'jest.xml',
        addFileAttribute: 'true',
        classNameTemplate: '{classname}',
        titleTemplate: '{title}',
        ancestorSeparator: ' > ',
      },
    ],
  ],
  projects: [
    {
      displayName: 'core',
      testEnvironment: 'node',
      roots: ['<rootDir>/packages/core'],
      testMatch: ['<rootDir>/packages/core/**/*.test.ts'],
      modulePathIgnorePatterns: ['<rootDir>/packages/core/build/'],
      transform: { '^.+\\.[cm]?[jt]sx?$': 'babel-jest' },
      transformIgnorePatterns: nodeIgnore,
    },
    {
      displayName: 'app',
      preset: 'jest-expo',
      roots: ['<rootDir>/src', '<rootDir>/modules'],
      testMatch: ['<rootDir>/src/**/*.test.ts', '<rootDir>/src/**/*.test.tsx', '<rootDir>/modules/**/*.test.ts'],
      // App code that imports the local face-detector module gets its Jest mock; the module's own
      // test imports './index' directly and is not redirected (002 tasks T003, T009).
      moduleNameMapper: {
        '(.*)/modules/face-detector$': '<rootDir>/modules/face-detector/__mocks__/index.ts',
        // 004: the still-image module likewise (contracts/still-image-module.md § Jest mock).
        '(.*)/modules/still-image$': '<rootDir>/modules/still-image/mock.ts',
        // 005: the share-image module likewise (contracts/share-image-module.md § Jest mock).
        '(.*)/modules/share-image$': '<rootDir>/modules/share-image/mock.ts',
        // 006: the store-billing module likewise (contracts/store-billing-module.md § Adapter).
        '(.*)/modules/store-billing$': '<rootDir>/modules/store-billing/mock.ts',
      },
      // Reanimated 4 / Worklets: resolve their web implementations under Jest (their documented setup).
      resolver: 'react-native-reanimated/jest/resolver',
      // Gesture Handler and Reanimated test setup (004 tasks T001).
      setupFiles: ['<rootDir>/scripts/jest/app-setup.cjs'],
      transformIgnorePatterns: appIgnore,
    },
    {
      displayName: 'tooling',
      testEnvironment: 'node',
      // 008 A-25: the ESLint rule's RuleTester tests live next to the rule in eslint-rules/.
      roots: ['<rootDir>/scripts', '<rootDir>/tests', '<rootDir>/eslint-rules'],
      testMatch: ['<rootDir>/scripts/**/*.test.ts', '<rootDir>/tests/**/*.test.ts', '<rootDir>/eslint-rules/**/*.test.ts'],
      testPathIgnorePatterns: ['/node_modules/', '<rootDir>/tests/golden/(?!display)'],
      transform: nodeTransform,
      transformIgnorePatterns: nodeIgnore,
    },
    {
      displayName: 'golden',
      testEnvironment: 'node',
      roots: ['<rootDir>/tests/golden'],
      testMatch: ['<rootDir>/tests/golden/**/*.test.ts'],
      testPathIgnorePatterns: ['/node_modules/', '<rootDir>/tests/golden/display'],
      transform: nodeTransform,
      transformIgnorePatterns: nodeIgnore,
    },
  ],
};

export default config;
