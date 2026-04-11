# PRD: vscode-glass

> **Status**: Draft v1.1  
> **Date**: 2026-04-10  
> **Author**: Product Team  
> **Target Release**: v1.0.0  
> **Changelog**: v1.1 — Added dual transparency modes (`inner-glass` / `window-opacity` / `both`) and `vscode-glass.mode` setting.

---

## 1. Overview

`vscode-glass` is a VS Code / VSCodium extension that applies a semi-transparent glass effect to the editor. It supports **two independent transparency modes**, configurable via `settings.json`:

- **`inner-glass`**: Uses VS Code's `workbench.colorCustomizations` API with `#RRGGBBAA` hex colors to make panels semitransparent relative to each other. The desktop wallpaper does NOT show through. Text and all foreground elements remain fully opaque. Works on all platforms (Wayland, X11, macOS, Windows).
- **`window-opacity`**: Uses `xprop -set _NET_WM_WINDOW_OPACITY` (OS-level) to make the entire VS Code window transparent so the desktop wallpaper shows through. Text is also semitransparent at this level, but remains readable at 85–90% opacity. Linux/XWayland only.
- **`both`** (default): Applies `inner-glass` first (always), then `window-opacity` on Linux. Delivers the best combined visual result.

The user controls transparency level and mode through `settings.json`. The v1 target environment is **Debian Linux with KDE Plasma 6 running on Wayland** (XWayland for `window-opacity` mode).

---

## 2. Problem Statement

Developers who use graphical desktop environments (especially tiling window managers or compositing desktops like KDE Plasma) often want their tools to match the visual aesthetic of their system. Terminal emulators have long supported transparency and blur effects ("glassmorphism"), but VS Code offers no native transparency control.

Today, developers who want a transparent VS Code must resort to:

- Patching VS Code's core files with tools like `Custom CSS and JS Loader`, which breaks on every update and triggers an "unsupported installation" warning.
- Using system-level compositor hacks that apply transparency globally (including to text), making code unreadable.
- Accepting that VS Code simply doesn't fit their desktop aesthetic.

None of these solutions are safe, stable, or user-friendly. `vscode-glass` addresses this gap by providing a first-class, installable extension that applies background-only transparency safely and without modifying VS Code internals.

---

## 3. Goals

| # | Goal | Success Metric |
|---|------|----------------|
| G-01 | Make it trivially easy to enable editor transparency | User installs extension, sets one value in `settings.json`, restarts editor — done |
| G-02 | In `inner-glass` mode, background is transparent but text/code is NOT | Zero readability degradation; text contrast remains at 100% |
| G-03 | Stable across VS Code updates | Extension does not break or require manual intervention after a VS Code update |
| G-04 | Works on Wayland + KDE Plasma 6 (`inner-glass` mode); works on XWayland (`window-opacity` mode) | Verified on Debian Bookworm + KDE Plasma 6 |
| G-05 | Simple, minimal-setting API | `vscode-glass.opacity` + `vscode-glass.mode` cover all primary use cases |

---

## 4. Non-Goals

The following are explicitly OUT OF SCOPE for `vscode-glass`:

- **Full-window transparency on non-Linux platforms in v1**: `window-opacity` mode is **Linux-only for v1** (requires XWayland + `x11-utils`). macOS and Windows do not support this mode in v1.
- **Blur effect**: No frosted-glass / background blur in v1. The background is transparent, not blurred.
- **`window-opacity` on native Wayland (no XWayland)**: This mode requires XWayland. Pure native Wayland without XWayland compatibility layer is not supported.
- **System-level compositor configuration**: The extension does not modify KWin, KDE settings, or any system compositor.
- **Animated transparency**: No animations or transitions when changing opacity.
- **Theme integration**: The extension does not modify, read, or apply color themes.
- **Patching VS Code core files**: The extension MUST NOT modify VS Code's own `workbench.html`, `main.css`, or any core distribution file.
- **Terminal panel transparency**: The integrated terminal's background is out of scope.

---

## 5. User Personas

### Persona 1 — Alex, the Aesthetic Arch User
Alex is a backend developer who runs KDE Plasma on Debian. Their entire desktop is themed with a dark glass aesthetic: transparent terminal, semi-transparent panels, blurred wallpaper. VS Code is the only tool that sticks out like a solid block. Alex wants their editor to blend into the desktop visually without sacrificing readability.

**Needs**: One-line install, single setting, no maintenance burden.

### Persona 2 — Jamie, the Ricing Enthusiast
Jamie posts their desktop setups on r/unixporn. They use a tiling window manager overlay (Bismuth/KWin scripts) with KDE Plasma and a custom wallpaper. Jamie wants VS Code to be part of the visual composition: code visible over wallpaper, not in a solid box.

**Needs**: Fine-grained opacity control (e.g., 0.85 for coding sessions, 0.5 for screenshots).

### Persona 3 — Sam, the VSCodium Privacy User
Sam avoids telemetry and uses VSCodium. They want the same aesthetic features available on VS Code to work on their fork.

**Needs**: Extension must work on VSCodium without modification.

---

## 6. User Stories

| ID | Story |
|----|-------|
| US-01 | As **Alex**, I want to install `vscode-glass` from the marketplace and have my editor background become transparent in under 2 minutes, so that I don't need to research custom CSS hacks. |
| US-02 | As **Jamie**, I want to set `vscode-glass.opacity` to a value between 0.0 and 1.0 in my `settings.json`, so that I can precisely control how transparent the background is. |
| US-03 | As **Alex**, I want my code text and syntax highlighting to remain fully opaque and legible regardless of the opacity setting, so that transparency never hurts my productivity. |
| US-04 | As **Sam**, I want the extension to work on VSCodium without additional steps, so that I don't have to use Microsoft's VS Code build just for aesthetics. |
| US-05 | As **Jamie**, I want the transparency effect to survive a VS Code update without breaking or requiring a reinstall, so that I don't lose my setup after updates. |
| US-06 | As **Alex**, I want to disable transparency completely by setting opacity to `1.0` (or by uninstalling the extension), so that I can revert to a standard editor when needed. |
| US-07 | As **Jamie**, I want to reload the window (`Developer: Reload Window`) after changing the opacity value and see the new transparency immediately, without restarting the entire editor. |

---

## 7. Functional Requirements

| ID | Requirement |
|----|-------------|
| FR-001 | The extension MUST apply a transparent background to the VS Code editor window on activation. |
| FR-002 | The extension MUST read the `vscode-glass.opacity` setting from `settings.json` and use it to determine the alpha level applied to the background. |
| FR-003 | The background transparency MUST NOT affect the opacity of text, syntax highlighting, icons, buttons, or any foreground UI element when in `inner-glass` mode. |
| FR-004 | The extension MUST work on KDE Plasma 6 running a Wayland session on a Debian-based Linux distribution. |
| FR-005 | The extension MUST NOT modify any VS Code core distribution file (e.g., `workbench.html`, core CSS files). |
| FR-006 | When the user changes `vscode-glass.opacity` and reloads the window, the new opacity MUST be applied within the same session. |
| FR-007 | The extension MUST be activatable via VS Code's extension activation events (e.g., `onStartupFinished`). |
| FR-008 | When `vscode-glass.opacity` is set to `1.0`, the editor background MUST appear fully opaque (no transparency applied). |
| FR-009 | When `vscode-glass.opacity` is set to `0.0`, the editor background MUST be fully transparent. |
| FR-010 | The extension MUST declare all required permissions and configuration in `package.json` so VS Code's extension host can load it correctly. |
| FR-011 | The extension MUST work on VSCodium without requiring source-level modifications. |
| FR-012 | The extension SHOULD display an informational notification if the current platform is not supported (non-Wayland, non-Linux), without crashing. |
| FR-013 | **`inner-glass` mode**: The extension MUST apply semitransparency to VS Code panels by injecting `#RRGGBBAA` hex values via `workbench.colorCustomizations`. The desktop wallpaper SHALL NOT be visible through the window. Text and foreground elements MUST remain fully opaque. This mode MUST work on all platforms (Wayland, X11, macOS, Windows). |
| FR-014 | **`window-opacity` mode**: The extension MUST invoke `xprop -set _NET_WM_WINDOW_OPACITY <value>` on the active VS Code window to make the entire window transparent, including making the desktop wallpaper visible through the glass. This mode is **Linux/XWayland only**; on other platforms or without `x11-utils` installed, the extension MUST skip this step and display an informational warning. |
| FR-015 | **`both` mode** (default): The extension MUST apply `inner-glass` first (unconditionally), then apply `window-opacity` when running on Linux with XWayland available. The combined effect delivers CSS-level panel translucency plus real desktop bleed-through. |
| FR-016 | The extension MUST read the `vscode-glass.mode` setting (`inner-glass` \| `window-opacity` \| `both`) and activate only the corresponding transparency mechanism(s). When the mode changes and the window is reloaded, the new mode MUST take effect without a full editor restart. |

---

## 8. Non-Functional Requirements

| ID | Requirement |
|----|-------------|
| NFR-001 | **Performance**: Extension activation MUST complete in under 500 ms. The transparency effect MUST NOT introduce visible UI lag or frame drops during code editing. |
| NFR-002 | **Stability**: The extension MUST NOT crash the VS Code extension host. Errors in the transparency layer MUST be caught and logged, not re-thrown. |
| NFR-003 | **No unsupported warning**: The extension MUST NOT trigger VS Code's "Your installation appears to be corrupt" warning. Core files MUST remain unmodified. |
| NFR-004 | **Maintainability**: The extension MUST be written in TypeScript. Code MUST pass ESLint and `tsc --noEmit` checks with zero errors. |
| NFR-005 | **Testability**: Critical logic MUST be unit-tested via Mocha. Integration behavior MUST be testable via `@vscode/test-electron`. |
| NFR-006 | **Update resilience**: The transparency mechanism MUST survive VS Code patch updates (e.g., 1.88.x → 1.88.y) without breaking. |
| NFR-007 | **Minimal footprint**: The packaged `.vsix` MUST be under 500 KB. No unnecessary runtime dependencies. |
| NFR-008 | **Accessibility**: Transparency MUST NOT reduce text contrast below WCAG AA (4.5:1 ratio) for code content when opacity ≥ 0.7. |
| NFR-009 | **Compatibility**: Must target VS Code engine `^1.85.0` or newer. |

---

## 9. Settings Specification

The extension contributes the following settings to VS Code's `settings.json`:

### `vscode-glass.opacity`

| Property | Value |
|----------|-------|
| **Type** | `number` |
| **Default** | `0.9` |
| **Minimum** | `0.1` |
| **Maximum** | `1.0` |
| **Step** | `0.01` (accepts any float in range) |
| **Scope** | `window` (applies per window/workspace) |
| **Description** | Controls the background opacity of the editor window. `1.0` = fully opaque (no effect). Values between `0.7` and `0.95` are recommended for daily use. Minimum enforced at `0.1` to prevent fully-invisible windows. |

**Example `settings.json`:**

```json
{
  "vscode-glass.opacity": 0.85
}
```

### `vscode-glass.mode`

| Property | Value |
|----------|-------|
| **Type** | `string` |
| **Enum** | `"inner-glass"` \| `"window-opacity"` \| `"both"` |
| **Default** | `"both"` |
| **Scope** | `window` |
| **Description** | Controls which transparency mechanism is used. `"inner-glass"` injects semitransparent colors into VS Code panels via `workbench.colorCustomizations` — desktop does NOT show through, works on all platforms. `"window-opacity"` sets OS-level window alpha via `xprop` — desktop shows through, Linux/XWayland only. `"both"` applies inner-glass always, then window-opacity on Linux for the best combined effect. |

**Enum values explained:**

| Value | Effect | Platform |
|-------|--------|----------|
| `inner-glass` | Panels semitransparent; text fully opaque; wallpaper hidden | All platforms |
| `window-opacity` | Entire window transparent; wallpaper visible; text semitransparent | Linux/XWayland only |
| `both` *(default)* | Both effects combined; best visual result | `inner-glass` everywhere + `window-opacity` on Linux |

**Example `settings.json`:**

```json
{
  "vscode-glass.opacity": 0.9,
  "vscode-glass.mode": "both"
}
```

### `vscode-glass.enabled`

| Property | Value |
|----------|-------|
| **Type** | `boolean` |
| **Default** | `true` |
| **Scope** | `window` |
| **Description** | Master switch for the glass effect. Set to `false` to disable transparency without changing the opacity value. |

**Example:**

```json
{
  "vscode-glass.enabled": false,
  "vscode-glass.opacity": 0.85,
  "vscode-glass.mode": "both"
}
```

> **Note**: When `enabled` is `false`, the editor renders as fully opaque regardless of the `opacity` value. The `opacity` setting is preserved for when the user re-enables the effect.

---

## 10. Acceptance Criteria

The extension is considered **done and working** when all of the following are true:

| # | Criterion |
|---|-----------|
| AC-01 | Installing the `.vsix` on VS Code 1.85+ on Debian + KDE Plasma 6 + Wayland applies a transparent background to the editor window. |
| AC-02 | Setting `vscode-glass.opacity: 0.85` and `vscode-glass.mode: "inner-glass"` in `settings.json` and reloading the window shows VS Code panels as semitransparent relative to each other — desktop wallpaper is NOT visible through the window. |
| AC-03 | In `inner-glass` mode: code text, syntax highlighting, and all foreground UI elements (sidebar, status bar icons, tabs) remain **fully opaque** and readable at any opacity value. |
| AC-04 | Setting `vscode-glass.opacity: 1.0` renders the editor as fully opaque — identical to having no extension installed. |
| AC-05 | VS Code does NOT show "Your installation appears to be corrupt" at any point after installing the extension. |
| AC-06 | Setting `vscode-glass.enabled: false` disables the effect without errors or crashes. |
| AC-07 | The extension loads and activates on VSCodium without modification. |
| AC-08 | `npm test` passes all unit and integration tests. |
| AC-09 | `tsc --noEmit` and ESLint report zero errors on the codebase. |
| AC-10 | The packaged `.vsix` file is under 500 KB. |
| AC-11 | Changing the opacity setting and running `Developer: Reload Window` applies the new value without requiring a full editor restart. |
| AC-12 | Setting `vscode-glass.mode: "window-opacity"` on Linux with XWayland available makes the **entire VS Code window** transparent, with the desktop wallpaper visibly showing through. |
| AC-13 | Setting `vscode-glass.mode: "window-opacity"` on a non-Linux platform (or on Linux without `x11-utils` installed) shows an informational warning and does NOT crash or throw an unhandled error. |
| AC-14 | Setting `vscode-glass.mode: "both"` (default) on Linux with XWayland produces the combined effect: panel-level CSS translucency (inner-glass) AND full-window desktop bleed-through (window-opacity). Changing mode and reloading applies the new mode within the same session. |

---

## 11. Out of Scope for v1

The following features are acknowledged as valuable but are explicitly deferred to future versions:

| Feature | Target Version |
|---------|----------------|
| Background blur (frosted glass effect) | v1.1 |
| Windows 10/11 support (`window-opacity` mode via DWM transparency API) | v1.2 |
| macOS support (`window-opacity` mode via NSWindow transparency) | v1.3 |
| `window-opacity` on native Wayland without XWayland | v1.1 (pending Electron/KWin protocol support) |
| Per-panel opacity (editor vs. sidebar vs. terminal) | v2.0 |
| Live preview slider in Settings UI | v1.1 |
| Animated opacity transitions | v2.0 |
| Integration with VS Code color themes | v2.0 |
| Tint/color overlay on transparent background | v2.0 |
| Auto-adjusting opacity based on active/inactive window state | v2.0 |

---

## 12. Open Questions

| # | Question | Owner | Status |
|---|----------|-------|--------|
| OQ-01 | **Mechanism**: What is the correct Wayland-compatible API to achieve per-window alpha without modifying VS Code's HTML/CSS? | Engineering | ✅ **Resolved** — Two mechanisms decided: `workbench.colorCustomizations` (#RRGGBBAA) for `inner-glass`; `xprop -set _NET_WM_WINDOW_OPACITY` for `window-opacity`. |
| OQ-02 | **Electron version**: Which version of Electron does VS Code 1.85+ ship with, and does that version support partial background transparency on Wayland via KWin's compositor protocol? | Engineering | Open |
| OQ-03 | **Extension API limits**: VS Code's public extension API has no built-in transparency control. Will we need to use `vscode.window.createWebviewPanel` or inject CSS via a supported mechanism? | Engineering | ✅ **Resolved** — `inner-glass` mode uses `workbench.colorCustomizations` (public VS Code API, no core file modification). `window-opacity` uses `xprop` shell command (no VS Code API needed). |
| OQ-04 | **VSCodium compatibility**: VSCodium ships without Microsoft's proprietary APIs. Does any planned mechanism rely on marketplace-only APIs that would break on VSCodium? | Engineering | Open |
| OQ-05 | **Wayland compositor support**: KDE Plasma 6 with KWin supports per-window alpha. Does Electron expose a way to set this, or must we use `xdg-decoration` / `plasma-wayland-protocols`? | Engineering | ✅ **Resolved** — `window-opacity` mode bypasses Wayland protocols entirely by targeting the XWayland bridge via `xprop`. Native Wayland (no XWayland) is deferred to v1.1. |
| OQ-06 | **WCAG compliance at low opacity**: At `opacity < 0.7`, text contrast may fall below WCAG AA (especially in `window-opacity` mode where text is also semitransparent). Should we enforce a minimum opacity floor, warn the user, or leave it to their discretion? | Product | Open |
| OQ-07 | **Marketplace availability**: Will the extension be published to the VS Code Marketplace, Open VSX (for VSCodium users), or both? What is the publishing strategy? | Product | Open |
| OQ-08 | **"Unsupported installation" risk**: If the mechanism requires ANY modification to VS Code's installed files (even temporary), is this acceptable? What is the fallback strategy? | Engineering | Open |
| OQ-09 | **`x11-utils` detection**: How should the extension detect whether `xprop` (from `x11-utils`) is available on the system? Should it run `which xprop` at activation, check `$PATH`, or attempt the call and catch failures? What is the correct user-facing message when the dependency is missing? | Engineering | Open |
