// RuleTester cases for facebreak/no-literal-ui-text (008 FR-031, FR-024, A-17; contracts/checks.md
// § Lint rule): one valid and one invalid case per bullet, plus file:line:col reporting.
import { Linter, RuleTester } from 'eslint';
import tseslint from 'typescript-eslint';

import rule from './no-literal-ui-text.js';

const languageOptions = {
  parser: tseslint.parser,
  parserOptions: { ecmaFeatures: { jsx: true } },
};

const tester = new RuleTester({ languageOptions });

tester.run('no-literal-ui-text', rule, {
  valid: [
    // Catalogue text.
    { code: 'const a = <Text>{messages("settings.open")}</Text>;' },
    { code: 'const a = <Button accessibilityLabel={messages("common.back")} />;' },
    // Allow list: brand and punctuation.
    { code: 'const a = <Text>FaceBreak</Text>;' },
    { code: 'const a = <Text> • </Text>;' },
    { code: 'const a = <Text>%</Text>;' },
    // Text without a letter.
    { code: 'const a = <Text>{"(1)"} - 2</Text>;' },
    // testID, nativeID and style are never text.
    { code: 'const a = <View testID="live-result" nativeID="result-text" style={{ fontFamily: "Roboto" }} />;' },
    // Non-text attributes may hold any string.
    { code: 'const a = <View accessibilityRole="header" pointerEvents="none" />;' },
    // Alert with catalogue text.
    { code: 'Alert.alert(messages("share.failed"), messages("common.tryAgain"));' },
    { code: 'ToastAndroid.show(messages("share.failed"), ToastAndroid.SHORT);' },
    { code: 'AccessibilityInfo.announceForAccessibility(text);' },
    // An error is logged, not rendered.
    { code: 'try { f(); } catch (error) { log(String(error)); }' },
    // A non-error `.message` (a prop named message) is fine.
    { code: 'const a = <Text>{props.message}</Text>;' },
    // numberOfLines with a reasoned comment.
    { code: 'const a = <Text\n  // i18n-clip-ok: the picker button is one line by design\n  numberOfLines={1}>{name}</Text>;' },
    { code: 'const a = <Text numberOfLines={1} // i18n-clip-ok: one-line title\n>{name}</Text>;' },
  ],
  invalid: [
    // JSXText with a letter.
    { code: 'const a = <Text>Hello</Text>;', errors: [{ messageId: 'literal', data: { text: 'Hello' }, line: 1, column: 17 }] },
    { code: 'const a = <Text>Größe</Text>;', errors: [{ messageId: 'literal' }] },
    // A string literal child.
    { code: 'const a = <Text>{"Try again"}</Text>;', errors: [{ messageId: 'literal' }] },
    // Each listed attribute.
    ...['accessibilityLabel', 'accessibilityHint', 'aria-label', 'title', 'placeholder', 'label', 'headerTitle', 'alt'].map((name) => ({
      code: `const a = <X ${name}="Open settings" />;`,
      errors: [{ messageId: 'attribute' as const, data: { text: 'Open settings', name } }],
    })),
    // Template literal with text in an attribute.
    { code: 'const a = <X accessibilityLabel={`${name}, premium`} />;', errors: [{ messageId: 'attribute' }] },
    // Conditional with a literal branch.
    { code: 'const a = <X title={busy ? messages("x") : "Wait"} />;', errors: [{ messageId: 'attribute' }] },
    // Message calls.
    { code: 'Alert.alert("Error", "Something failed");', errors: [{ messageId: 'call' }, { messageId: 'call' }] },
    { code: 'ToastAndroid.show(`Saved ${n}`, ToastAndroid.SHORT);', errors: [{ messageId: 'call' }] },
    { code: 'AccessibilityInfo.announceForAccessibility("No face detected");', errors: [{ messageId: 'call' }] },
    { code: 'try { f(); } catch (e) { Alert.alert(messages("x"), e.message); }', errors: [{ messageId: 'errorText' }] },
    // A caught error rendered in JSX (FR-024).
    { code: 'try { f(); } catch (problem) { const a = <Text>{problem.message}</Text>; }', errors: [{ messageId: 'errorText' }] },
    { code: 'const a = <Text>{String(error)}</Text>;', errors: [{ messageId: 'errorText' }] },
    { code: 'const a = <Text>{loadError?.message}</Text>;', errors: [{ messageId: 'errorText' }] },
    { code: 'const a = <X accessibilityLabel={err.message} />;', errors: [{ messageId: 'errorText' }] },
    // numberOfLines without the comment.
    { code: 'const a = <Text numberOfLines={2}>{title}</Text>;', errors: [{ messageId: 'clip' }] },
    // A comment without a reason does not count.
    { code: 'const a = <Text\n  // i18n-clip-ok:\n  numberOfLines={2}>{title}</Text>;', errors: [{ messageId: 'clip' }] },
  ],
});

describe('reporting', () => {
  it('reports file:line:col with the literal (US7 AC3)', () => {
    const linter = new Linter();
    const results = linter.verify(
      'const a = (\n  <View>\n    <Text>Hard coded</Text>\n  </View>\n);\n',
      [{ files: ['**/*.tsx'], languageOptions, plugins: { facebreak: { rules: { 'no-literal-ui-text': rule } } }, rules: { 'facebreak/no-literal-ui-text': 'error' } }],
      'src/ui/example.tsx',
    );
    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({ line: 3, column: 11, ruleId: 'facebreak/no-literal-ui-text' });
    expect(results[0]?.message).toContain('Hard coded');
  });
});
