# vscode-glass

Make your VS Code / VSCodium editor background transparent. Bring the glass aesthetic to your code editor with configurable opacity.

![vscode-glass demo](docs/demo.gif)

## Features

- **Inner Glass** — Makes VS Code panels semi-transparent relative to each other using CSS color tokens with alpha. Text and UI controls remain **fully opaque**. Works on all platforms.
- **Window Opacity** — Makes the entire VS Code window transparent, letting your desktop wallpaper show through. Linux with XWayland only.
- **Live settings** — Changes apply instantly without reloading the editor.

## Requirements

| Mode | Requirements |
|------|-------------|
| `inner-glass` | None — works on all platforms |
| `window-opacity` | Linux, VS Code launched via the bundled `code-x11` script, `x11-utils` package |

### `window-opacity` setup (Linux + Wayland)

This mode requires VS Code to run under XWayland. The bundled launcher script handles this:

```bash
# Copy the script to your PATH
cp docs/code-x11 ~/.local/bin/code-x11
chmod +x ~/.local/bin/code-x11

# Always launch VS Code with this script when using window-opacity
code-x11
```

A `.desktop` file for KDE/GNOME app launchers is also included at `docs/VSCode-X11-vscode-glass.desktop`.

### Installing x11-utils (Debian/Ubuntu)

```bash
sudo apt install x11-utils
```

## Settings

| Setting | Type | Default | Description |
|---------|------|---------|-------------|
| `vscode-glass.enabled` | boolean | `true` | Enable or disable the extension |
| `vscode-glass.opacity` | number (0.1–1.0) | `0.9` | Background opacity level |
| `vscode-glass.mode` | string | `"inner-glass"` | Transparency mode: `inner-glass` or `window-opacity` |

### Example `settings.json`

```json
{
  "vscode-glass.enabled": true,
  "vscode-glass.opacity": 0.85,
  "vscode-glass.mode": "inner-glass"
}
```

## Modes Explained

### `inner-glass` (recommended)
Injects semi-transparent colors into VS Code's `workbench.colorCustomizations`. The background of each panel (editor, sidebar, activity bar, terminal, etc.) becomes translucent relative to the others. **Text, icons, and UI controls remain fully opaque** — readability is never affected.

> Works on all platforms — Windows, macOS, Linux (Wayland, X11).

### `window-opacity`
Uses `xprop` to set the `_NET_WM_WINDOW_OPACITY` property on the VS Code window. The entire window becomes semi-transparent and your desktop wallpaper shows through.

> **Note:** This is an OS-level effect. The X11 compositor applies transparency to
> the entire window, including text. However, using a **high-contrast theme** (like
> a light theme or a dark theme with bright colors like GitHub Dark, Monokai, or
> Dracula) minimizes the visual impact — text remains readable while the desktop
> shows through subtly. This is the recommended workaround for `window-opacity` mode.

> Linux only. Requires XWayland (VS Code running under XWayland on Wayland compositors). Requires `x11-utils` installed.

## Troubleshooting

**xprop not found**
Install `x11-utils`: `sudo apt install x11-utils`

**Window opacity not applying (Wayland)**
Make sure VS Code was launched via the `code-x11` script (see Requirements above). Launching with the regular `code` command starts VS Code on native Wayland, where `xprop` has no effect.

**Extension not activating / no effect on startup**
vscode-glass uses the `onStartupFinished` activation event — it activates *after* VS Code
finishes loading all core components. If you open the **Output** panel (`Ctrl+Shift+U`) and
select **vscode-glass** from the dropdown, you should see activation logs within a few
seconds of VS Code opening.

**Colors look wrong after disabling the extension**
Open VS Code settings and clear `workbench.colorCustomizations` manually, or set `vscode-glass.enabled: false` and reload.

## Known Limitations

- **`inner-glass` base color is hardcoded**: The base color is `#1e1e1e` (VS Code dark theme default). This mode does NOT detect or adapt to the active color theme — light theme support is planned for v2.
- **`window-opacity` affects text**: This is an X11 compositor limitation, not a bug. The entire window (text included) becomes semi-transparent. Use a **high-contrast theme** (light theme or colorful dark themes like GitHub Dark, Monokai, Dracula) to keep text readable while still seeing the desktop through. If text readability is critical, use `inner-glass` instead.
- **`window-opacity` requires XWayland**: Does NOT work on native Wayland without XWayland. VS Code must run under XWayland.
- **Linux only for `window-opacity`**: Not available on macOS or Windows.

## License

MIT
