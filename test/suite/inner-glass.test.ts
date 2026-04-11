import * as assert from 'assert';

// Minimal stubs for vscode API (used in inner-glass module indirectly via color-utils)
// Full integration tests run with @vscode/test-electron in Phase 7.
// Here we test the logic that does NOT require the vscode host.

import { applyAlpha, mergeColorCustomizations, removeInjectedKeys } from '../../src/color-utils';
import { GLASS_TOKENS, BASE_COLOR } from '../../src/inner-glass';

suite('inner-glass — token definitions', () => {
  test('GLASS_TOKENS has exactly 20 entries', () => {
    assert.strictEqual(GLASS_TOKENS.length, 20);
  });

  test('GLASS_TOKENS includes editor.background', () => {
    assert.ok(GLASS_TOKENS.includes('editor.background'));
  });

  test('GLASS_TOKENS includes terminal.background', () => {
    assert.ok(GLASS_TOKENS.includes('terminal.background'));
  });

  test('BASE_COLOR is 6 hex chars without #', () => {
    assert.match(BASE_COLOR, /^[0-9a-f]{6}$/i);
  });
});

suite('inner-glass — color logic (via color-utils)', () => {
  test('apply(0.9): all 20 tokens end with "e6"', () => {
    const opacity = 0.9;
    for (const token of GLASS_TOKENS) {
      const color = applyAlpha(BASE_COLOR, opacity);
      assert.ok(color.endsWith('e6'), `${token} should end with e6, got ${color}`);
    }
  });

  test('apply(0.5): all 20 tokens end with "80"', () => {
    const opacity = 0.5;
    for (const token of GLASS_TOKENS) {
      const color = applyAlpha(BASE_COLOR, opacity);
      assert.ok(color.endsWith('80'), `${token} should end with 80, got ${color}`);
    }
  });

  test('mergeColorCustomizations preserves user keys when applying', () => {
    const existing = { 'my.custom.color': '#ff0000', 'editor.background': '#000000ff' };
    const injected: Record<string, string> = {};
    for (const t of GLASS_TOKENS) { injected[t] = applyAlpha(BASE_COLOR, 0.9); }
    const merged = mergeColorCustomizations(existing, injected);
    assert.strictEqual(merged['my.custom.color'], '#ff0000');
    assert.ok(merged['editor.background'].endsWith('e6'));
  });

  test('removeInjectedKeys removes all GLASS_TOKENS and preserves user keys', () => {
    const existing: Record<string, string> = { 'my.custom.color': '#ff0000' };
    for (const t of GLASS_TOKENS) { existing[t] = '#1e1e1ee6'; }
    const cleaned = removeInjectedKeys(existing, GLASS_TOKENS);
    assert.strictEqual(cleaned['my.custom.color'], '#ff0000');
    for (const t of GLASS_TOKENS) {
      assert.ok(!(t in cleaned), `${t} should be removed`);
    }
  });

  test('restore with only GLASS_TOKENS results in empty object', () => {
    const existing: Record<string, string> = {};
    for (const t of GLASS_TOKENS) { existing[t] = '#1e1e1ee6'; }
    const cleaned = removeInjectedKeys(existing, GLASS_TOKENS);
    assert.deepStrictEqual(cleaned, {});
  });
});
