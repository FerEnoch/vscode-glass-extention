import { GlassConfig } from './config';
import * as innerGlass from './inner-glass';
import * as windowOpacity from './window-opacity';
import * as vscode from 'vscode';

/**
 * Applies the glass effect based on the provided configuration.
 *
 * Routes to the correct transparency engine(s) based on `config.mode` and the
 * current platform. If the extension is disabled (`config.enabled === false`),
 * calls {@link cleanup} to remove all effects instead.
 *
 * ### Fallback Matrix
 *
 * | Mode              | Linux                                      | Non-Linux                  |
 * |-------------------|--------------------------------------------|-----------------------------|
 * | `"inner-glass"`   | inner-glass only                           | inner-glass only            |
 * | `"window-opacity"`| window-opacity only                        | no-op (silent)              |
 * | `"both"`          | inner-glass first, then window-opacity     | inner-glass only (silent)   |
 *
 * @param config - The current {@link GlassConfig} read from user settings
 */
export async function apply(config: GlassConfig, out?: vscode.OutputChannel): Promise<void> {
  if (!config.enabled) {
    out?.appendLine('[glass-manager] disabled → cleanup');
    await cleanup();
    return;
  }

  const isLinux = process.platform === 'linux';
  const applyInner = config.mode === 'inner-glass' || config.mode === 'both';
  const applyWindow = (config.mode === 'window-opacity' || config.mode === 'both') && isLinux;

  out?.appendLine(`[glass-manager] isLinux=${isLinux}, applyInner=${applyInner}, applyWindow=${applyWindow}`);

  if (applyInner) {
    out?.appendLine('[glass-manager] applying inner-glass...');
    await innerGlass.apply(config.opacity);
    out?.appendLine('[glass-manager] inner-glass done');
  }

  if (applyWindow) {
    out?.appendLine('[glass-manager] applying window-opacity...');
    await windowOpacity.apply(config.opacity, out);
    out?.appendLine('[glass-manager] window-opacity done');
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
