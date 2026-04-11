import * as vscode from 'vscode';
import { applyAlpha, mergeColorCustomizations, removeInjectedKeys } from './color-utils';

/**
 * The 20 VS Code color tokens that vscode-glass injects with semi-transparent values.
 *
 * These cover all major UI areas: editor, sidebar, activity bar, panels, tabs,
 * title bar, terminal, and notifications. Each token receives `#RRGGBBAA`
 * where AA is derived from the user's opacity setting.
 */
export const GLASS_TOKENS: string[] = [
  'editor.background',
  'editorWidget.background',
  'editorHoverWidget.background',
  'editorSuggestWidget.background',
  'sideBar.background',
  'sideBarSectionHeader.background',
  'activityBar.background',
  'panel.background',
  'panelSectionHeader.background',
  'statusBar.background',
  'statusBar.noFolderBackground',
  'statusBar.debuggingBackground',
  'tab.activeBackground',
  'tab.inactiveBackground',
  'tab.unfocusedActiveBackground',
  'editorGroupHeader.tabsBackground',
  'titleBar.activeBackground',
  'titleBar.inactiveBackground',
  'terminal.background',
  'notifications.background',
];

/**
 * Base color for inner-glass mode (dark theme).
 *
 * Hardcoded to `1e1e1e` (VS Code's default dark background) for v1.
 * Light theme support (dynamic base detection) is planned for v2 — see ADR-4.
 */
export const BASE_COLOR = '1e1e1e';

/**
 * Applies the inner-glass effect by injecting semi-transparent color tokens
 * into `workbench.colorCustomizations` at the Global (User) scope.
 *
 * Reads the existing `colorCustomizations`, builds a map of all 20 {@link GLASS_TOKENS}
 * with `applyAlpha(BASE_COLOR, opacity)`, merges (preserving pre-existing user keys),
 * and writes back to Global settings.
 *
 * @param opacity - Opacity value between 0.1 and 1.0. Determines the alpha channel of injected colors.
 * @throws Shows an error message via `vscode.window.showErrorMessage` on failure (does not throw).
 */
export async function apply(opacity: number): Promise<void> {
  try {
    const workbenchConfig = vscode.workspace.getConfiguration('workbench');
    const existing: Record<string, string> =
      workbenchConfig.get<Record<string, string>>('colorCustomizations') ?? {};

    const injected: Record<string, string> = {};
    for (const token of GLASS_TOKENS) {
      injected[token] = applyAlpha(BASE_COLOR, opacity);
    }

    const merged = mergeColorCustomizations(existing, injected);
    await workbenchConfig.update(
      'colorCustomizations',
      merged,
      vscode.ConfigurationTarget.Global
    );
  } catch (err) {
    vscode.window.showErrorMessage(
      `vscode-glass: Failed to apply inner-glass — ${err instanceof Error ? err.message : String(err)}`
    );
  }
}

/**
 * Restores `workbench.colorCustomizations` by removing all {@link GLASS_TOKENS} keys.
 *
 * If no user keys remain after removal, sets `colorCustomizations` to `undefined`
 * to fully clean up. Pre-existing user keys that are NOT glass tokens are preserved.
 *
 * Errors are silently ignored — this may be called during extension shutdown.
 */
export async function restore(): Promise<void> {
  try {
    const workbenchConfig = vscode.workspace.getConfiguration('workbench');
    const existing: Record<string, string> =
      workbenchConfig.get<Record<string, string>>('colorCustomizations') ?? {};

    const cleaned = removeInjectedKeys(existing, GLASS_TOKENS);

    if (Object.keys(cleaned).length === 0) {
      await workbenchConfig.update(
        'colorCustomizations',
        undefined,
        vscode.ConfigurationTarget.Global
      );
    } else {
      await workbenchConfig.update(
        'colorCustomizations',
        cleaned,
        vscode.ConfigurationTarget.Global
      );
    }
  } catch {
    // Silently ignore errors on restore — extension may be shutting down
  }
}
