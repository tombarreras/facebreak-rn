// App Jest project setup (004 tasks T001): Gesture Handler's test setup and Reanimated's mock, so
// app tests can render gesture components.
/* global jest */
require('react-native-gesture-handler/jestSetup');

jest.mock('react-native-reanimated', () => require('react-native-reanimated/mock'));
