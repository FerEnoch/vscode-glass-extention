import * as assert from 'assert';
import { opacityToAlphaHex, applyAlpha, mergeColorCustomizations, removeInjectedKeys } from '../../src/color-utils';

suite('color-utils', () => {
  suite('opacityToAlphaHex', () => {
    test('0.9 → "e6"', () => assert.strictEqual(opacityToAlphaHex(0.9), 'e6'));
    test('0.1 → "1a"', () => assert.strictEqual(opacityToAlphaHex(0.1), '1a'));
    test('1.0 → "ff"', () => assert.strictEqual(opacityToAlphaHex(1.0), 'ff'));
    test('0.0 → "00"', () => assert.strictEqual(opacityToAlphaHex(0.0), '00'));
    test('clamps above 1.0 → "ff"', () => assert.strictEqual(opacityToAlphaHex(1.5), 'ff'));
    test('clamps below 0.0 → "00"', () => assert.strictEqual(opacityToAlphaHex(-0.1), '00'));
  });

  suite('applyAlpha', () => {
    test('"1e1e1e", 0.9 → "#1e1e1ee6"', () => assert.strictEqual(applyAlpha('1e1e1e', 0.9), '#1e1e1ee6'));
    test('strips leading # from base', () => assert.strictEqual(applyAlpha('#1e1e1e', 0.9), '#1e1e1ee6'));
  });

  suite('mergeColorCustomizations', () => {
    test('injected keys overwrite matching existing', () => {
      const result = mergeColorCustomizations(
        { 'editor.background': '#000000ff', 'other.key': '#aabbcc' },
        { 'editor.background': '#1e1e1ee6' }
      );
      assert.strictEqual(result['editor.background'], '#1e1e1ee6');
      assert.strictEqual(result['other.key'], '#aabbcc');
    });
    test('preserves pre-existing keys not in injected', () => {
      const result = mergeColorCustomizations({ 'my.key': '#ffffff' }, { 'editor.background': '#1e1e1ee6' });
      assert.ok('my.key' in result);
    });
  });

  suite('removeInjectedKeys', () => {
    test('removes specified keys', () => {
      const result = removeInjectedKeys({ 'editor.background': '#1e1e1ee6', 'my.key': '#fff' }, ['editor.background']);
      assert.ok(!('editor.background' in result));
    });
    test('preserves non-specified keys', () => {
      const result = removeInjectedKeys({ 'editor.background': '#1e1e1ee6', 'my.key': '#fff' }, ['editor.background']);
      assert.strictEqual(result['my.key'], '#fff');
    });
    test('returns empty object when all keys removed', () => {
      const result = removeInjectedKeys({ 'editor.background': '#1e1e1ee6' }, ['editor.background']);
      assert.deepStrictEqual(result, {});
    });
  });
});
