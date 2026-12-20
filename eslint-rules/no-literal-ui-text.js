// facebreak/no-literal-ui-text (008 FR-031, FR-024, research §11, A-17; contracts/checks.md § Lint rule).
// User-visible text must come from the catalogue. Flags, in app/ and src/ UI files:
// - JSX text containing a letter;
// - string or template literals with a letter in the text-bearing attributes below;
// - the message arguments of Alert.alert, ToastAndroid.show and AccessibilityInfo.announceForAccessibility;
// - a caught error's `.message` or `String(error)` rendered in JSX (FR-024);
// - `numberOfLines` without an `// i18n-clip-ok: <reason>` comment on the same line or the line above (A-17).
// Allowed: the strings of ui-text-allow.json (brand and punctuation). testID, nativeID and style values
// are never text attributes, so they are never checked.
'use strict';

const ALLOW = new Set(require('./ui-text-allow.json').allowed);

const TEXT_ATTRIBUTES = new Set(['accessibilityLabel', 'accessibilityHint', 'aria-label', 'title', 'placeholder', 'label', 'headerTitle', 'alt']);

/** Callee `Object.method` → indexes of the message arguments. */
const MESSAGE_CALLS = {
  'Alert.alert': [0, 1],
  'ToastAndroid.show': [0],
  'AccessibilityInfo.announceForAccessibility': [0],
};

const LETTER = /\p{L}/u;
const ERROR_NAME = /^(e|ex|err|error|exception|caught|reason)$|Error$/;
const CLIP_OK = /^\s*i18n-clip-ok:\s*\S/;

const hasLetter = (text) => LETTER.test(text);
const allowed = (text) => ALLOW.has(text.trim());
const flaggedText = (text) => hasLetter(text) && !allowed(text);

/** The literal text of a string literal or a template literal's static parts, else null. */
function literalText(node) {
  if (!node) return null;
  if (node.type === 'Literal' && typeof node.value === 'string') return node.value;
  if (node.type === 'TemplateLiteral') return node.quasis.map((q) => q.value.cooked ?? q.value.raw).join(' ');
  return null;
}

function calleeName(callee) {
  if (callee.type !== 'MemberExpression' || callee.computed) return null;
  if (callee.object.type !== 'Identifier' || callee.property.type !== 'Identifier') return null;
  return `${callee.object.name}.${callee.property.name}`;
}

/** Whether the identifier names a caught error: a catch-clause parameter, or an error-like name. */
function isCaughtError(context, identifier) {
  if (identifier.type !== 'Identifier') return false;
  const scope = context.sourceCode.getScope(identifier);
  let current = scope;
  while (current) {
    const variable = current.set.get(identifier.name);
    if (variable) {
      if (variable.defs.some((d) => d.type === 'CatchClause')) return true;
      break;
    }
    current = current.upper;
  }
  return ERROR_NAME.test(identifier.name);
}

/** `x.message` or `String(x)` where x is a caught error. */
function isErrorText(context, node) {
  if (!node) return false;
  if (node.type === 'MemberExpression' && !node.computed && node.property.type === 'Identifier' && node.property.name === 'message') {
    return isCaughtError(context, node.object);
  }
  if (node.type === 'ChainExpression') return isErrorText(context, node.expression);
  if (node.type === 'CallExpression' && node.callee.type === 'Identifier' && node.callee.name === 'String' && node.arguments.length === 1) {
    return isCaughtError(context, node.arguments[0]);
  }
  return false;
}

function attributeName(node) {
  if (node.name.type === 'JSXIdentifier') return node.name.name;
  if (node.name.type === 'JSXNamespacedName') return `${node.name.namespace.name}:${node.name.name.name}`;
  return null;
}

/** @type {import('eslint').Rule.RuleModule} */
module.exports = {
  meta: {
    type: 'problem',
    docs: { description: 'User-visible text must come from the message catalogue (008 FR-031).' },
    schema: [],
    messages: {
      literal: 'Literal UI text "{{text}}": use a catalogue key (messages(...)) instead.',
      attribute: 'Literal text "{{text}}" in {{name}}: use a catalogue key instead.',
      call: 'Literal text "{{text}}" passed to {{callee}}: use a catalogue key instead.',
      errorText: 'Error text rendered to the user: show a catalogue message and log the detail locally (FR-024).',
      clip: 'numberOfLines can clip translated text: add "// i18n-clip-ok: <reason>" on this line or the line above (A-17).',
    },
  },
  create(context) {
    const source = context.sourceCode;
    const comments = source.getAllComments();
    // A reasoned comment on the attribute's line, or ending on the line above it.
    const clipOkOn = (line) => comments.some((c) => (c.loc.start.line === line || c.loc.end.line === line - 1) && CLIP_OK.test(c.value));

    const checkExpression = (node, report) => {
      const text = literalText(node);
      if (text !== null && flaggedText(text)) report('literal', text);
    };

    return {
      JSXText(node) {
        const text = node.value.trim();
        if (text.length > 0 && flaggedText(text)) context.report({ node, messageId: 'literal', data: { text } });
      },
      JSXExpressionContainer(node) {
        if (node.parent.type === 'JSXAttribute') return;
        const expression = node.expression;
        if (isErrorText(context, expression)) {
          context.report({ node, messageId: 'errorText' });
          return;
        }
        // A string literal child: {'Hello'}.
        const text = literalText(expression);
        if (text !== null && flaggedText(text)) context.report({ node, messageId: 'literal', data: { text: text.trim() } });
      },
      JSXAttribute(node) {
        const name = attributeName(node);
        if (name === null) return;
        if (name === 'numberOfLines') {
          const line = node.loc.end.line;
          if (!clipOkOn(line) && !clipOkOn(node.loc.start.line)) context.report({ node, messageId: 'clip' });
          return;
        }
        if (!TEXT_ATTRIBUTES.has(name) || node.value === null) return;
        const value = node.value.type === 'JSXExpressionContainer' ? node.value.expression : node.value;
        if (isErrorText(context, value)) {
          context.report({ node, messageId: 'errorText' });
          return;
        }
        const report = (messageId, text) => context.report({ node, messageId: messageId === 'literal' ? 'attribute' : messageId, data: { text: text.trim(), name } });
        checkExpression(value, report);
        if (value.type === 'ConditionalExpression') {
          checkExpression(value.consequent, report);
          checkExpression(value.alternate, report);
        }
      },
      CallExpression(node) {
        const name = calleeName(node.callee);
        if (name === null || !Object.prototype.hasOwnProperty.call(MESSAGE_CALLS, name)) return;
        for (const index of MESSAGE_CALLS[name]) {
          const argument = node.arguments[index];
          if (!argument) continue;
          if (isErrorText(context, argument)) {
            context.report({ node: argument, messageId: 'errorText' });
            continue;
          }
          const text = literalText(argument);
          if (text !== null && flaggedText(text)) context.report({ node: argument, messageId: 'call', data: { text: text.trim(), callee: name } });
        }
      },
    };
  },
};
