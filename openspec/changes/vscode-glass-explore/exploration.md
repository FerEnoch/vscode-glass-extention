# Exploration: vscode-glass — Technical Feasibility

**Date**: 2026-04-11  
**VS Code**: 1.115.0  
**Electron**: 39.8.5  
**Target**: Debian Linux + KDE Plasma 6 + Wayland (KWin 6.3.6) + VSCodium (WM_CLASS: vscodium)

---

## Current State

No VS Code extension currently exists that achieves a true glass/transparent-background effect on Linux. The VS Code Extension API (`vscode.d.ts`) has **no sanctioned API for window opacity or transparency**. Extensions run in a sandboxed Node.js process with `nodeIntegration: false`, `contextIsolation: true`, `sandbox: true` — they cannot `require('electron')` to access `BrowserWindow` directly.

---

## Affected Areas

No existing codebase. This is a greenfield extension.

- `src/extension.ts` — main extension entry point (to be created)
- `package.json` — extension manifest with `contributes.configuration` for opacity setting
- `src/windowOpacity.ts` — window ID discovery + xprop opacity setter (to be created)
- `src/colorCustomizations.ts` — optional: workbench.colorCustomizations helper (to be created)

---

## Technical Findings

### 1. Electron APIs for Transparency

| API | Linux Support | Notes |
|-----|--------------|-------|
| `BrowserWindow.setOpacity(n)` | ❌ NO-OP on Linux | Confirmed by Electron 39 docs: "does nothing on Linux" |
| `BrowserWindow({ opacity: n })` | ❌ NO-OP on Linux | Only Windows + macOS |
| `BrowserWindow({ transparent: true })` | ✅ Works on Linux | Must be set at creation time, cannot be changed post-creation |
| `BrowserWindow({ backgroundMaterial })` | ❌ Windows only | Mica/Acrylic |
| `vibrancy` property | ❌ macOS only | |

**Key limitation**: VS Code does NOT create its `BrowserWindow` with `transparent: true`. This cannot be changed from within an extension because:
1. Extensions run in a sandboxed renderer/Node.js process
2. VS Code uses `contextIsolation: true` + `sandbox: true` — no `require('electron')`
3. `@electron/remote` is deprecated and not available in VS Code's Electron build

### 2. VS Code Extension API Limitations

- **`vscode.window`** namespace has no opacity, transparency, or background API
- **`workbench.colorCustomizations`** supports `#RRGGBBAA` (8-digit hex with alpha channel) ✅
  - This affects VS Code's own UI layers (editor bg, sidebar, tabs) relative to each other
  - Does **NOT** make the window transparent to the desktop/compositor
- **Custom CSS injection** (via `be5invis.vscode-custom-css` technique) patches `workbench.html` directly, which works but modifies VS Code installation files

### 3. Display Environment (Confirmed)

```
DISPLAY=:0 (XWayland)
WAYLAND_DISPLAY=wayland-0 (KWin Wayland compositor)
```

VS Code and VSCodium run on **XWayland** by default, even when KDE Wayland is active. XWayland translates X11 calls to Wayland internally.

**Critical finding**: KWin (Wayland compositor) **respects the X11 `_NET_WM_WINDOW_OPACITY` property** on XWayland windows. This is confirmed live:

```bash
# Setting 85% opacity on VSCodium window (WM_CLASS: vscodium, VSCodium)
xprop -id 0x1800004 -f _NET_WM_WINDOW_OPACITY 32c -set _NET_WM_WINDOW_OPACITY 3650722201
# → SUCCESS (KWin applied it visually)
```

`xprop` is available at `/usr/bin/xprop` on this Debian system.  
KWin config has `translucencyEnabled=true` ✅

### 4. Window Discovery

From the extension's Node.js process, the VS Code/VSCodium window can be found via:

```bash
# Scan all X11 windows and find ones with WM_CLASS matching "code" or "vscodium"
xprop -root | grep "_NET_CLIENT_LIST" 
# Then for each window ID, check WM_CLASS with xprop -id $WID WM_CLASS
```

The extension can run this via `child_process.exec()` (fully available in VS Code extensions).

**VSCodium-specific**: WM_CLASS is `("vscodium", "VSCodium")` — different from VS Code's `("code", "Code")`.

### 5. `workbench.colorCustomizations` + RGBA

VS Code supports `#RRGGBBAA` format for ALL color tokens, including `editor.background`, `sideBar.background`, `editorGroupHeader.tabsBackground`, etc. Example:

```json
"workbench.colorCustomizations": {
  "editor.background": "#1e1e1e88",      // 53% opaque dark
  "sideBar.background": "#1e1e1e88",
  "terminal.background": "#1e1e1e88"
}
```

**This does NOT produce desktop transparency**. It makes VS Code UI elements semi-transparent to each other (e.g., scrolled content visible through the editor area). Without the Electron window being transparent, the window background color is still rendered.

---

## Approaches

### Approach A: `_NET_WM_WINDOW_OPACITY` via `xprop` — **RECOMMENDED**

Makes the entire VS Code/VSCodium window semi-transparent at the compositor level.

**How it works**:
1. Extension reads `vscode-glass.opacity` from user settings (e.g., `0.85`)
2. Extension runs `xprop` via `child_process.exec` to find the VS Code window by `WM_CLASS`
3. Extension sets `_NET_WM_WINDOW_OPACITY` on the window to `round(opacity * 0xFFFFFFFF)`
4. KWin compositor applies the opacity — the window becomes semi-transparent, showing the desktop wallpaper through

**Pros**:
- ✅ Verified to work on KDE Plasma 6 + Wayland (via XWayland)
- ✅ No VS Code installation file modification
- ✅ Works for VS Code AND VSCodium (different WM_CLASS but same mechanism)
- ✅ Reactive: can respond to `onDidChangeConfiguration`
- ✅ Clean: removed when extension deactivates (set back to 0xFFFFFFFF)
- ✅ Only `xprop` required (pre-installed on most Debian/KDE systems)

**Cons**:
- ⚠️ Makes the ENTIRE window transparent (text + background), not just background
- ⚠️ Linux-only (though VS Code's own `setOpacity()` is Windows/macOS only)
- ⚠️ Requires `xprop` to be installed (standard X11 tool, part of `x11-utils`)
- ⚠️ Window ID must be re-discovered on workspace reload/new window
- ⚠️ Race condition: extension activates before the window is fully registered with X11

**Effort**: Low-Medium

---

### Approach B: CSS-Only via `workbench.colorCustomizations` (Semi-Glass)

Uses the VS Code API to set all background color tokens with alpha values.

**How it works**:
1. Extension reads `vscode-glass.opacity` setting
2. Calculates alpha channel value: `Math.round((1 - opacity) * 255).toString(16)`
3. Programmatically updates `workbench.colorCustomizations` in user settings
4. VS Code re-renders with the new alpha values

**Pros**:
- ✅ Fully sanctioned VS Code API
- ✅ No system tools required  
- ✅ Works identically on all platforms
- ✅ "Transparent background, readable text" — EXACTLY this model, because text color is unaffected

**Cons**:
- ❌ Does NOT show the desktop through — the Electron window background remains opaque
- ⚠️ Creates a "frosted within VS Code" look (layers transparent to each other)
- ⚠️ Must patch ~20 different color tokens for all panels

**Effort**: Low

---

### Approach C: Custom CSS + JS Loader technique (True Glass)

Patches `workbench.html` to inject CSS that sets `body { background: transparent !important }`. Combined with a patched Electron `--window-transparent` approach.

**How it works**:
1. Extension writes a CSS file with `body, .monaco-workbench { background: transparent !important }`
2. Patches `/usr/share/code/resources/app/out/vs/code/electron-browser/workbench/workbench.html` to include it
3. Sets the Electron window's background color to transparent via CSS

**Pros**:
- ✅ Can achieve "transparent background, opaque text" — the ideal effect
- ✅ Used by popular extensions (be5invis.vscode-custom-css, ~10M installs)

**Cons**:
- ❌ Modifies VS Code **installation files** → shows "Installation Appears Corrupted" warning
- ❌ Patches reset on every VS Code update
- ❌ Requires VS Code restart after patching
- ❌ Does NOT actually make window transparent without also setting `transparent:true` in BrowserWindow (which is set at creation time, not changeable)
- ❌ Needs elevated permissions for system-wide VS Code install
- ⚠️ NOT transparent to desktop without BrowserWindow change

**Effort**: High + fragile

---

### Approach D: KWin Script (Persistent Rule)

Write a KWin script that watches for VS Code/VSCodium windows and auto-applies opacity.

**Pros**:
- ✅ System-level, persistent
- ✅ Applies even before VS Code is fully loaded

**Cons**:
- ❌ Outside the VS Code extension — requires separate install
- ❌ Not controllable from `settings.json`

**Effort**: Medium, but not a VS Code extension

---

## Recommendation

**Use Approach A (`xprop` + `_NET_WM_WINDOW_OPACITY`) with Approach B (`workbench.colorCustomizations`) as an optional enhancement.**

### Primary: Approach A — `xprop` window opacity

This is the ONLY approach that:
1. Makes the window actually transparent to the desktop
2. Works without modifying VS Code installation files
3. Is controllable from `settings.json`
4. Has been verified to work on this exact environment

**The "transparent background, solid text" limitation**: Approach A makes everything transparent, including text. If the requirement strictly needs text to remain opaque while only background is transparent, this cannot be achieved without either:
- Modifying VS Code's Electron window creation (requires file patching)
- OR using Approach B only (which doesn't show desktop)

**Pragmatic recommendation**: Use Approach A with a reasonable default opacity (0.85-0.90). At these opacity levels, text remains perfectly readable. This is how virtually all "glass window" effects work on Linux (Discord, Spotify, etc. all use `_NET_WM_WINDOW_OPACITY` at 80-90%).

### Secondary: Offer Approach B as optional CSS Enhancement

The extension can ALSO offer `workbench.colorCustomizations` control as a complementary feature, allowing users to tune the color tone of UI elements (e.g., make sidebar slightly different transparency than editor).

---

## Risks

1. **xprop not installed**: On minimal Debian installs, `xprop` might not be present. Fix: check at activation time, show error message with install instructions (`sudo apt install x11-utils`).

2. **Window not found**: Race condition if extension activates before VS Code's X11 window is registered. Fix: retry with exponential backoff (3 attempts × 500ms).

3. **Multiple VS Code windows**: If user has multiple VS Code windows open, need to identify the correct one. Fix: match by PID when possible, or apply to all windows with matching WM_CLASS.

4. **VS Code update resets nothing**: Unlike file-patching approaches, `xprop` leaves no traces in the installation. The extension simply needs to re-apply on restart.

5. **VS Code switching to native Wayland**: If VS Code adds `--ozone-platform=wayland` support in the future, XWayland won't be used and `_NET_WM_WINDOW_OPACITY` won't work. This is not currently the case in VS Code 1.115.0.

6. **KWin compositor disabled**: If the user disables compositing, opacity won't be applied. Rare, but handle gracefully.

7. **VSCodium WM_CLASS differences**: VSCodium uses `vscodium`/`VSCodium` vs VS Code's `code`/`Code`. Must handle both.

8. **Settings sync**: If user syncs settings between machines (Linux → Windows/Mac), `xprop` calls will fail silently on non-Linux. The extension should detect the OS first.

---

## Alternatives Considered

| Approach | Ruled Out Because |
|----------|-------------------|
| `Electron BrowserWindow.setOpacity()` | Does nothing on Linux (documented) |
| `require('electron')` from extension | contextIsolation:true + sandbox:true blocks this |
| `@electron/remote` | Deprecated, not available in VS Code's Electron |
| Custom CSS loader (file patching) | Modifies installation, resets on updates, still doesn't achieve full glass |
| KWin Script (standalone) | Not a VS Code extension, not controllable from settings.json |

---

## feasibility

**MEDIUM-HIGH**

The effect IS achievable on KDE Plasma + Wayland (via XWayland) without system-level hacks. The limitation is that the entire window becomes transparent (not just the background). For a "glass editor" aesthetic, this is perfectly acceptable and is verified to work.

---

## Ready for Proposal

**Yes** — with the clarification to the user:

> The `xprop` approach makes the **entire VS Code window** semi-transparent (all content, including text, becomes slightly transparent). This is the standard "glass window" effect on Linux and looks great at 85-90% opacity. The "transparent background, opaque text" effect (as in macOS vibrancy) is NOT achievable on Linux without patching VS Code's installation files.

If the user accepts this tradeoff, the implementation is straightforward and ready to specify.
