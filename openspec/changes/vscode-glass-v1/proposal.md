# Proposal: vscode-glass v1 — Dual-Mode Editor Transparency

## Intent

Build a VS Code / VSCodium extension that applies visual transparency to the editor on Linux (Debian + KDE Plasma + Wayland/XWayland). No sanctioned VS Code API exists for window transparency; the extension achieves the effect via two complementary mechanisms: CSS color token injection (`inner-glass`) and X11 compositor-level opacity (`window-opacity`).

## Scope

### In Scope
- `inner-glass` mode: inject `#RRGGBBAA` hex colors into `workbench.colorCustomizations` for all major background tokens
- `window-opacity` mode: set `_NET_WM_WINDOW_OPACITY` via `xprop` shell command (Linux/XWayland only)
- `both` mode (default): apply `inner-glass` first, then `window-opacity`
- Settings: `vscode-glass.opacity` (0.1–1.0), `vscode-glass.mode`, `vscode-glass.enabled`
- Reactive config: respond to `onDidChangeConfiguration` without restart
- Activation/deactivation with full cleanup (restore default colors + full opacity)
- Graceful fallback when `xprop` is unavailable or window not found
- Support VS Code (`WM_CLASS: code`) and VSCodium (`WM_CLASS: vscodium`)

### Out of Scope
- `window-opacity` on Windows or macOS (Electron `setOpacity` is no-op on Linux; not needed there)
- Blur / vibrancy / frosted glass effects
- Per-panel opacity control (all tokens use the same opacity value in v1)
- Custom CSS file injection / workbench.html patching
- KWin scripts or system-level configuration

## Capabilities

### New Capabilities
- `glass-inner`: CSS background token injection with alpha channel control
- `glass-window-opacity`: X11 window opacity via xprop shell command

### Modified Capabilities
None — this is a greenfield project.

## Approach

Dual-module architecture under `src/`:

1. `config.ts` — reads and watches the three settings
2. `color-utils.ts` — pure opacity-to-hex-alpha conversion utilities
3. `inner-glass.ts` — builds the `workbench.colorCustomizations` map and writes it via `vscode.workspace.getConfiguration`
4. `window-opacity.ts` — discovers X11 window IDs via `xprop -root` + `WM_CLASS` filter, then sets `_NET_WM_WINDOW_OPACITY` with retry logic
5. `glass-manager.ts` — orchestrates both modules based on mode and platform
6. `extension.ts` — calls `glassManager.apply()` on activate and `glassManager.cleanup()` on deactivate; hooks `onDidChangeConfiguration`

## Affected Areas

| Area | Impact | Description |
|------|--------|-------------|
| `src/extension.ts` | New | Extension entry point |
| `src/glass-manager.ts` | New | Mode orchestration |
| `src/inner-glass.ts` | New | CSS token injection |
| `src/window-opacity.ts` | New | xprop shell integration |
| `src/config.ts` | New | Settings reader/watcher |
| `src/color-utils.ts` | New | Hex/alpha utilities |
| `package.json` | New | Extension manifest + contributes.configuration |
| `test/suite/` | New | Unit + integration tests |

## Risks

| Risk | Likelihood | Mitigation |
|------|------------|------------|
| `xprop` not installed | Low | Check at activation; show actionable error (`sudo apt install x11-utils`) |
| Race condition: window not yet X11-registered | Medium | Retry 3×500ms backoff |
| Multiple VS Code windows open | Medium | Apply to all matching WM_CLASS windows |
| VS Code switches to native Wayland (future) | Low | OS + DISPLAY check; graceful no-op |
| Theme color unknown at apply time | Low | Hardcode sensible dark-theme defaults; SHOULD read active theme |
| Settings sync to non-Linux machine | Low | `window-opacity` skips when `process.platform !== 'linux'` |

## Rollback Plan

- Extension can be disabled from VS Code Extensions panel at any time
- On `deactivate()`, `inner-glass.restore()` removes all injected `workbench.colorCustomizations` keys and `window-opacity.restore()` sets `_NET_WM_WINDOW_OPACITY = 0xFFFFFFFF`
- No VS Code installation files are modified — no permanent state outside `settings.json`
- Setting `vscode-glass.enabled = false` triggers the same cleanup without uninstalling

## Dependencies

- `xprop` CLI (`x11-utils` package, pre-installed on most Debian/KDE systems)
- `vscode` API ≥ 1.60 (for `workbench.colorCustomizations` programmatic write)
- Node.js `child_process.exec` (available in VS Code extension host)

## Success Criteria

- [ ] At 0.9 opacity with `both` mode, VS Code window shows desktop wallpaper through compositor
- [ ] All background UI tokens (editor, sidebar, tabs, terminal, panel) render with alpha
- [ ] Toggling `vscode-glass.enabled = false` fully restores original colors and opacity
- [ ] Extension deactivation fully restores state — no leftover opacity on window
- [ ] Works on VSCodium and VS Code (different WM_CLASS)
- [ ] Error message shown when `xprop` is not found; extension remains usable in `inner-glass` mode
- [ ] All unit tests pass with `npm test`
