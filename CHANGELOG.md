# Changelog

All notable changes to vscode-glass will be documented in this file.

## [Unreleased]

### Changed
- Removed `both` mode — it had no meaningful semantic difference from running each mode
  separately and caused user confusion about which effect was active.
- Default mode changed from `both` to `inner-glass`. Inner-glass is the safe, cross-platform
  choice: text stays fully opaque and no OS-level setup is required.
- `window-opacity` description now documents that text is also affected (X11 compositor limitation)
  and recommends using a high-contrast theme to minimize the visual impact while still seeing the desktop.
- `glass-manager.apply()` is now a full state reconciliation: switching modes always cleans up
  the previous mode's effects, leaving a deterministic state.

## [0.1.0] - 2026-04-11

### Added
- `inner-glass` mode: CSS color token injection for panel-level transparency (all platforms)
- `window-opacity` mode: xprop-based window transparency for Linux/XWayland
- `vscode-glass.opacity` setting (0.1–1.0, default 0.9)
- `vscode-glass.mode` setting (`inner-glass` | `window-opacity`)
- `vscode-glass.enabled` setting (boolean, default true)
- Live settings reactivity via `onDidChangeConfiguration`
- Automatic cleanup on extension deactivation
- Graceful fallback when xprop is unavailable or on non-Linux platforms

### Technical notes
- Uses `onStartupFinished` activation event (not `*`) to avoid slowing down VS Code startup.
- `window-opacity` requires VS Code to run under XWayland. Use `code --ozone-platform=x11`
  or the bundled `docs/code-x11` launcher script on KDE Plasma + Wayland setups.
