// SMOKE TEST:
// 1. Press F5 in VS Code to launch Extension Development Host
// 2. Open Settings (Ctrl+,) and verify vscode-glass.opacity/mode/enabled appear
// 3. Verify workbench.colorCustomizations in User settings contains injected tokens
// 4. Change vscode-glass.opacity → verify live update (no reload needed)
// 5. Set vscode-glass.enabled = false → verify colorCustomizations cleaned up
// 6. Close Extension Development Host → verify clean state

import * as vscode from 'vscode';
import { readConfig } from './config';
import * as glassManager from './glass-manager';

/**
 * Activates the vscode-glass extension.
 *
 * Reads the current configuration, applies the glass effect immediately,
 * and registers a listener for configuration changes to apply updates live.
 *
 * @param context - The VS Code extension context, used to register disposables
 */
export function activate(context: vscode.ExtensionContext): void {
  // Apply glass on activation
  const initialConfig = readConfig();
  glassManager.apply(initialConfig).catch((err: unknown) => {
    vscode.window.showErrorMessage(
      `vscode-glass: Activation failed — ${err instanceof Error ? err.message : String(err)}`
    );
  });

  // React to settings changes
  const configListener = vscode.workspace.onDidChangeConfiguration(e => {
    if (e.affectsConfiguration('vscode-glass')) {
      const newConfig = readConfig();
      glassManager.apply(newConfig).catch((err: unknown) => {
        vscode.window.showErrorMessage(
          `vscode-glass: Failed to apply settings — ${err instanceof Error ? err.message : String(err)}`
        );
      });
    }
  });

  context.subscriptions.push(configListener);
}

/**
 * Deactivates the vscode-glass extension.
 *
 * Performs a best-effort cleanup: removes injected color tokens and restores
 * window opacity to fully opaque. Errors are silently swallowed because
 * VS Code does not guarantee this function completes before shutdown.
 */
export function deactivate(): void {
  // Best-effort cleanup — VS Code may not await this
  glassManager.cleanup().catch(() => {
    // Silently ignore — extension is shutting down
  });
}
