# Changelog

All notable changes to vscode-glass will be documented in this file.

## [0.1.0] - 2026-04-11

### Added
- `inner-glass` mode: CSS color token injection for panel-level transparency (all platforms)
- `window-opacity` mode: xprop-based window transparency for Linux/XWayland
- `both` mode (default): combines inner-glass and window-opacity
- `vscode-glass.opacity` setting (0.1–1.0, default 0.9)
- `vscode-glass.mode` setting (`inner-glass` | `window-opacity` | `both`)
- `vscode-glass.enabled` setting (boolean, default true)
- Live settings reactivity via `onDidChangeConfiguration`
- Automatic cleanup on extension deactivation
- Graceful fallback to `inner-glass` when xprop is unavailable or on non-Linux platforms
