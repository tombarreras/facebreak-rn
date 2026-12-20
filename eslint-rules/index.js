// The local ESLint plugin `facebreak` (008 contracts/checks.md § Lint rule).
'use strict';

module.exports = {
  meta: { name: 'facebreak' },
  rules: {
    'no-literal-ui-text': require('./no-literal-ui-text.js'),
  },
};
