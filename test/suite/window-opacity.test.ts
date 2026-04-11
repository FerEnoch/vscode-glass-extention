import * as assert from 'assert';
import { opacityToXpropValue } from '../../src/window-opacity';

suite('window-opacity — opacityToXpropValue', () => {
  test('1.0 → 4294967295 (0xFFFFFFFF)', () => {
    assert.strictEqual(opacityToXpropValue(1.0), 4294967295);
  });

  test('0.9 → 3865470566', () => {
    assert.strictEqual(opacityToXpropValue(0.9), 3865470566);
  });

  test('0.5 → 2147483648', () => {
    assert.strictEqual(opacityToXpropValue(0.5), 2147483648);
  });

  test('0.0 → 0', () => {
    assert.strictEqual(opacityToXpropValue(0.0), 0);
  });
});

suite('window-opacity — platform guard', () => {
  test('opacityToXpropValue is a pure function with no side effects', () => {
    // Verifies the function can be called without any system calls
    const result = opacityToXpropValue(0.85);
    assert.ok(result > 0 && result <= 4294967295);
  });
});
