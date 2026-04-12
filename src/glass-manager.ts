import { GlassConfig } from './config';
import * as innerGlass from './inner-glass';
import * as windowOpacity from './window-opacity';
import * as vscode from 'vscode';

/**
 * Applies the glass effect based on the provided configuration.
 *
 * Routes to the correct transparency engine based on `config.mode` and the
 * current platform. If the extension is disabled (`config.enabled === false`),
 * calls {@link cleanup} to remove all effects instead.
 *
 * Each call is a full state reconciliation: the active mode is applied and the
 * inactive mode is explicitly restored, so switching modes always leaves a clean state.
 *
 * ### Platform behaviour
 *
 * | Mode              | Linux                        | Non-Linux             |
 * |-------------------|------------------------------|-----------------------|
 * | `"inner-glass"`   | inner-glass only             | inner-glass only      |
 * | `"window-opacity"`| window-opacity only          | no-op (silent)        |
 *
 * @param config - The current {@link GlassConfig} read from user settings
 * @param out - Optional OutputChannel for diagnostic logging
 */
export async function apply(config: GlassConfig, out?: vscode.OutputChannel): Promise<void> {
  if (!config.enabled) {
    out?.appendLine('[glass-manager] disabled → cleanup');
    await cleanup();
    return;
  }

  const isLinux = process.platform === 'linux';
  out?.appendLine(`[glass-manager] mode=${config.mode}, isLinux=${isLinux}`);

  if (config.mode === 'inner-glass') {
    // Apply inner-glass, restore window-opacity
    out?.appendLine('[glass-manager] applying inner-glass...');
    await innerGlass.apply(config.opacity);
    out?.appendLine('[glass-manager] inner-glass done');

    if (isLinux) {
      out?.appendLine('[glass-manager] restoring window-opacity...');
      await windowOpacity.restore();
      out?.appendLine('[glass-manager] window-opacity restored');
    }
  } else {
    // mode === 'window-opacity'
    // Restore inner-glass first (clean up CSS tokens)
    out?.appendLine('[glass-manager] restoring inner-glass...');
    await innerGlass.restore();
    out?.appendLine('[glass-manager] inner-glass restored');

    if (isLinux) {
      out?.appendLine('[glass-manager] applying window-opacity...');
      await windowOpacity.apply(config.opacity, out);
      out?.appendLine('[glass-manager] window-opacity done');
    } else {
      out?.appendLine('[glass-manager] window-opacity skipped (not Linux)');
    }
  }
}

/**
 * Removes all glass effects, restoring VS Code to its original state.
 *
 * Always restores inner-glass (removes injected color tokens). Only attempts
 * to restore window opacity on Linux (where xprop is available).
 * Errors during restore are silently swallowed — the extension may be shutting down.
 */
export async function cleanup(): Promise<void> {
  await innerGlass.restore();

  if (process.platform === 'linux') {
    await windowOpacity.restore();
  }
}
