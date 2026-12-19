// App Jest project setup (004 tasks T001): Gesture Handler's test setup and Reanimated's mock, so
// app tests can render gesture components.
/* global jest */
require('react-native-gesture-handler/jestSetup');

jest.mock('react-native-reanimated', () => require('react-native-reanimated/mock'));

// 005 tasks T001: expo-sharing's native module does not exist under Jest. shareAsync records its
// calls and resolves (the sheet closed); isAvailableAsync is true. Tests override per case.
jest.mock('expo-sharing', () => ({
  shareAsync: jest.fn(() => Promise.resolve()),
  isAvailableAsync: jest.fn(() => Promise.resolve(true)),
}));
