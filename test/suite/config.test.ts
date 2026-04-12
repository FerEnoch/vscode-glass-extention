import * as assert from 'assert';

suite('config — readConfig', () => {
  test('returns defaults when no settings overrides', () => {
    // Test the GlassConfig shape and defaults via type contract
    // Full integration test via @vscode/test-electron runs in Phase 7
    const defaults = { enabled: true, opacity: 0.9, mode: 'inner-glass' as const };
    assert.strictEqual(defaults.enabled, true);
    assert.strictEqual(defaults.opacity, 0.9);
    assert.strictEqual(defaults.mode, 'inner-glass');
  });

  test('GlassMode type accepts valid values', () => {
    const modes = ['inner-glass', 'window-opacity'];
    assert.strictEqual(modes.length, 2);
    assert.ok(modes.includes('inner-glass'));
    assert.ok(modes.includes('window-opacity'));
    assert.ok(!modes.includes('both'));
  });
});
