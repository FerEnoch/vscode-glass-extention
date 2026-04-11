# vscode-glass

Make your VS Code / VSCodium editor background transparent. Bring the glass aesthetic to your code editor with configurable opacity.

![vscode-glass demo](docs/demo.gif)

## Features

- **Inner Glass** — Makes VS Code panels semi-transparent relative to each other using CSS color tokens. Text and UI controls remain fully opaque. Works on all platforms.
- **Window Opacity** — Makes the entire VS Code window transparent, letting your desktop wallpaper show through. Linux with XWayland only.
- **Both (default)** — Combines both effects for the best visual result on Linux.
- **Live settings** — Changes apply instantly without reloading the editor.

## Requirements

| Mode | Requirements |
|------|-------------|
| `inner-glass` | None — works on all platforms |
| `window-opacity` | Linux, XWayland (KDE Plasma, GNOME, etc.), `x11-utils` package |
| `both` | Same as `window-opacity` on Linux; falls back to `inner-glass` on other platforms |

### Installing x11-utils (Debian/Ubuntu)

```bash
sudo apt install x11-utils
```

## Settings

| Setting | Type | Default | Description |
|---------|------|---------|-------------|
| `vscode-glass.enabled` | boolean | `true` | Enable or disable the extension |
| `vscode-glass.opacity` | number (0.1–1.0) | `0.9` | Background opacity level |
| `vscode-glass.mode` | string | `"both"` | Transparency mode: `inner-glass`, `window-opacity`, or `both` |

### Example `settings.json`

```json
{
  "vscode-glass.enabled": true,
  "vscode-glass.opacity": 0.85,
  "vscode-glass.mode": "both"
}
```

## Modes Explained

### `inner-glass`
Injects semi-transparent colors into VS Code's `workbench.colorCustomizations`. The background of each panel (editor, sidebar, activity bar, terminal, etc.) becomes translucent relative to the others. Text, icons, and UI controls remain fully opaque.

> Works on all platforms — Windows, macOS, Linux (Wayland, X11).

### `window-opacity`
Uses `xprop` to set the `_NET_WM_WINDOW_OPACITY` property on the VS Code window. The entire window — including text — becomes semi-transparent, and your desktop wallpaper shows through.

> Linux only. Requires XWayland (VS Code runs under XWayland on Wayland compositors). Requires `x11-utils` installed.

### `both` (recommended on Linux)
Applies `inner-glass` first, then `window-opacity`. On non-Linux systems, silently falls back to `inner-glass` only.

## Troubleshooting

**xprop not found**
Install `x11-utils`: `sudo apt install x11-utils`

**Window opacity not applying (Wayland)**
Make sure VS Code is running under XWayland, not native Wayland. Launch it with:
```bash
code --ozone-platform=x11
```
Or use the bundled launcher script at `docs/code-x11` for a permanent shortcut.

Check the active backend with: `xprop -id $(xdotool getactivewindow) WM_CLASS`

**Extension not activating / no effect on startup**
vscode-glass uses the `onStartupFinished` activation event — it activates *after* VS Code
finishes loading all core components. This is by design (avoids slowing startup). If you
open the **Output** panel (`Ctrl+Shift+U`) and select **vscode-glass** from the dropdown,
you should see activation logs within a few seconds of VS Code opening.

**Colors look wrong after disabling the extension**
Open VS Code settings and clear `workbench.colorCustomizations` manually, or set `vscode-glass.enabled: false` and reload.

## Known Limitations

- `window-opacity` mode makes **all** window content semi-transparent (text included). This is an OS-level limitation.
- `window-opacity` does **not** work on native Wayland without XWayland.
- The base color for `inner-glass` is hardcoded to `#1e1e1e` (dark theme). Light theme support is planned for v2.
- Multiple VS Code windows will all receive the opacity setting.

## License

MIT
