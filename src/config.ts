import * as vscode from 'vscode';

/** Transparency mode for vscode-glass. */
export type GlassMode = 'inner-glass' | 'window-opacity' | 'both';

/**
 * Configuration object for vscode-glass, read from `vscode.workspace.getConfiguration('vscode-glass')`.
 *
 * @property enabled - Whether the extension is active. When `false`, all transparency effects are removed.
 * @property opacity - Background opacity level from 0.1 (very transparent) to 1.0 (fully opaque).
 * @property mode - Which transparency engine(s) to use:
 *   - `"inner-glass"` — CSS color token injection only (all platforms)
 *   - `"window-opacity"` — xprop-based window transparency (Linux/XWayland only)
 *   - `"both"` — applies inner-glass first, then window-opacity (falls back to inner-glass on non-Linux)
 */
export interface GlassConfig {
  enabled: boolean;
  opacity: number;
  mode: GlassMode;
}

/**
 * Reads the current vscode-glass configuration from VS Code workspace settings.
 *
 * Falls back to sensible defaults when settings are not explicitly configured:
 * - `enabled`: `true`
 * - `opacity`: `0.9`
 * - `mode`: `"both"`
 *
 * @returns A fully-populated {@link GlassConfig} object
 */
export function readConfig(): GlassConfig {
  const cfg = vscode.workspace.getConfiguration('vscode-glass');
  return {
    enabled: cfg.get<boolean>('enabled', true),
    opacity: cfg.get<number>('opacity', 0.9),
    mode: cfg.get<GlassMode>('mode', 'both'),
  };
}
