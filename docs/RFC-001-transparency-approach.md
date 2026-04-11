# RFC-001: Transparency Implementation for vscode-glass

## Status

**Accepted** — 2026-04-10

| Field       | Value                                                       |
| ----------- | ----------------------------------------------------------- |
| Author      | vscode-glass core team                                      |
| Created     | 2026-04-10                                                  |
| Updated     | 2026-04-10                                                  |
| Target      | v1.0.0                                                      |
| Platform    | VS Code / VSCodium (Electron) — Debian + KDE Plasma/Wayland |

---

## Summary

`vscode-glass` provides **dual-mode transparency** for VS Code, configurable via `settings.json`:

1. **`inner-glass`** — Injects `#RRGGBBAA` hex colors into `workbench.colorCustomizations`, making VS Code panels semi-transparent relative to each other. Desktop wallpaper does NOT show through. Works on all platforms.

2. **`window-opacity`** — Uses `xprop` to set `_NET_WM_WINDOW_OPACITY` on the VS Code window at the X11/XWayland level. The entire window becomes transparent (including text), but remains legible at 85–90% opacity. Linux/XWayland only.

3. **`both`** (default) — Applies inner-glass CSS tokens first, then window-opacity on Linux. On non-Linux platforms, silently falls back to inner-glass only.

The user controls a single `vscode-glass.opacity` value (0.0–1.0) and selects the mode via `vscode-glass.mode`. The extension determines the best strategy based on mode + platform and applies transparency in real time.

---

## Motivation

### The Problem

VS Code's dark and light themes use fully opaque background colors. Users who want a translucent, "frosted glass" aesthetic — especially on tiling window managers or beautiful desktop wallpapers — have no built-in way to achieve it. Existing community extensions either:

1. Patch Electron internals (fragile, breaks on every update, triggers "installation corrupt" warnings), or
2. Call `BrowserWindow.setOpacity()` which makes the **entire** window transparent — text, icons, scrollbars, everything — rendering the editor unusable at low opacity values.

### The Goal

Provide a **configurable** transparency effect where:

- **Inner-glass mode**: All background surfaces become semi-transparent while text, icons, cursors, and interactive elements remain fully opaque.
- **Window-opacity mode**: The entire window becomes translucent, allowing the desktop wallpaper to show through — practical at high opacity (85–90%).
- **Both mode**: Combine inner translucency between panels WITH desktop pass-through for maximum visual effect.
- The effect is controlled by `vscode-glass.opacity` (strength) and `vscode-glass.mode` (strategy).
- No files are patched, no checksums are broken, no admin privileges are needed.

---

## Detailed Design

### Mode A: Inner-Glass (CSS Color Token Injection)

VS Code resolves workbench colors in this priority order:

```
workbench.colorCustomizations (highest)  ← we write here
  → User color theme
    → Default dark/light theme (lowest)
```

By writing `#RRGGBBAA` values to `workbench.colorCustomizations`, we overlay semi-transparent backgrounds without modifying the active theme. When the extension deactivates, it removes these overrides, restoring the original appearance.

#### Key Insight

The alpha channel in `#RRGGBBAA` controls the opacity of **that specific CSS color**, not the window. A value of `#1e1e1eb3` means "dark gray at 70% opacity" — the background surface shows through to whatever is behind it in the Chromium rendering stack.

**Characteristics**:
- Desktop wallpaper does NOT show through — this is inner translucency between VS Code panels
- Text and foreground elements remain fully opaque and readable
- Works on all platforms (Windows, macOS, Linux)
- Uses only the standard `vscode.*` API surface
- No "corrupt installation" warnings

#### Inner-Glass Algorithm

```typescript
function opacityToAlphaHex(opacity: number): string {
  const clamped = Math.max(0, Math.min(1, opacity));
  const alphaByte = Math.round(clamped * 255);
  return alphaByte.toString(16).padStart(2, '0');
}

function applyAlpha(hexColor: string, opacity: number): string {
  const baseColor = hexColor.substring(0, 7);
  const alpha = opacityToAlphaHex(opacity);
  return `${baseColor}${alpha}`;
}
```

**Reference table**:

| Opacity | Alpha byte (decimal) | Alpha hex | Example result   |
| ------- | -------------------- | --------- | ---------------- |
| 1.0     | 255                  | `ff`      | `#1e1e1eff`      |
| 0.95    | 242                  | `f2`      | `#1e1e1ef2`      |
| 0.9     | 230                  | `e6`      | `#1e1e1ee6`      |
| 0.85    | 217                  | `d9`      | `#1e1e1ed9`      |
| 0.8     | 204                  | `cc`      | `#1e1e1ecc`      |
| 0.7     | 179                  | `b3`      | `#1e1e1eb3`      |
| 0.5     | 128                  | `80`      | `#1e1e1e80`      |
| 0.3     | 77                   | `4d`      | `#1e1e1e4d`      |
| 0.1     | 26                   | `1a`      | `#1e1e1e1a`      |

#### Application Mechanism

```typescript
async function applyInnerGlass(opacity: number): Promise<void> {
  const colorOverrides: Record<string, string> = {};
  for (const [token, defaultColor] of Object.entries(GLASS_TOKENS)) {
    colorOverrides[token] = applyAlpha(defaultColor, opacity);
  }

  const config = vscode.workspace.getConfiguration('workbench');
  const existing = config.get<Record<string, string>>(
    'colorCustomizations'
  ) ?? {};

  // Merge: preserve user's non-glass customizations
  const merged = { ...existing, ...colorOverrides };

  await config.update(
    'colorCustomizations',
    merged,
    vscode.ConfigurationTarget.Global
  );
}

async function removeInnerGlass(): Promise<void> {
  const config = vscode.workspace.getConfiguration('workbench');
  const existing = config.get<Record<string, string>>(
    'colorCustomizations'
  ) ?? {};

  const cleaned = { ...existing };
  for (const token of Object.keys(GLASS_TOKENS)) {
    delete cleaned[token];
  }

  const value = Object.keys(cleaned).length > 0 ? cleaned : undefined;
  await config.update(
    'colorCustomizations',
    value,
    vscode.ConfigurationTarget.Global
  );
}
```

### Mode B: Window-Opacity (xprop / OS-level)

Uses `xprop` to set the `_NET_WM_WINDOW_OPACITY` X11 atom on the VS Code window. This makes the entire Electron window translucent at the compositing level, allowing the desktop wallpaper to show through.

**Characteristics**:
- Desktop wallpaper DOES show through
- Entire window becomes transparent (including text) — but legible at 85–90%
- Linux/XWayland only — requires `x11-utils` package installed
- Cleanup on `deactivate()`: restore opacity to `0xFFFFFFFF` (fully opaque)

#### Window ID Discovery Algorithm

```typescript
import { execSync } from 'child_process';

interface WindowInfo {
  windowId: string;
}

/**
 * Discovers the VS Code / VSCodium window ID by:
 * 1. Reading the root window's _NET_CLIENT_LIST for all top-level windows
 * 2. Filtering by WM_CLASS matching code/Code or vscodium/VSCodium
 * 3. Returning the first match (or retrying up to 3 times with 500ms delay)
 */
function discoverWindowId(): WindowInfo | null {
  const MAX_RETRIES = 3;
  const RETRY_DELAY_MS = 500;

  for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
    try {
      // Step 1: Get all top-level window IDs
      const clientList = execSync(
        'xprop -root _NET_CLIENT_LIST',
        { encoding: 'utf-8', timeout: 5000 }
      );

      // Parse: _NET_CLIENT_LIST(WINDOW): window id # 0x4200003, 0x4200004, ...
      const match = clientList.match(/window id #\s*(.+)/);
      if (!match) continue;

      const windowIds = match[1]
        .split(',')
        .map((id) => id.trim())
        .filter(Boolean);

      // Step 2: Check each window's WM_CLASS
      for (const wid of windowIds) {
        try {
          const wmClass = execSync(
            `xprop -id ${wid} WM_CLASS`,
            { encoding: 'utf-8', timeout: 2000 }
          );

          // WM_CLASS(STRING) = "code", "Code"
          // WM_CLASS(STRING) = "vscodium", "VSCodium"
          const isVSCode = /("code"|"Code"|"vscodium"|"VSCodium")/.test(wmClass);
          if (isVSCode) {
            return { windowId: wid };
          }
        } catch {
          // Window may have closed between listing and querying
          continue;
        }
      }
    } catch {
      // xprop not available or X server not reachable
    }

    // Retry with delay (except on last attempt)
    if (attempt < MAX_RETRIES - 1) {
      execSync(`sleep ${RETRY_DELAY_MS / 1000}`);
    }
  }

  return null;
}
```

#### xprop Opacity Application

```typescript
/**
 * Sets the window opacity via _NET_WM_WINDOW_OPACITY X11 atom.
 *
 * The atom expects a 32-bit cardinal value where:
 *   0xFFFFFFFF = fully opaque
 *   0x00000000 = fully transparent
 *
 * Formula: value = Math.round(opacity * 0xFFFFFFFF)
 *
 * Examples:
 *   opacity 1.0  → 4294967295 (0xFFFFFFFF)
 *   opacity 0.9  → 3865470566 (0xE6666666)
 *   opacity 0.85 → 3650722898 (0xD9999999)  ← recommended sweet spot
 */
function setWindowOpacity(windowId: string, opacity: number): boolean {
  const clamped = Math.max(0.1, Math.min(1.0, opacity));
  const value = Math.round(clamped * 0xFFFFFFFF);

  try {
    execSync(
      `xprop -id ${windowId} -f _NET_WM_WINDOW_OPACITY 32c -set _NET_WM_WINDOW_OPACITY ${value}`,
      { timeout: 5000 }
    );
    return true;
  } catch {
    return false;
  }
}

function restoreWindowOpacity(windowId: string): void {
  try {
    execSync(
      `xprop -id ${windowId} -f _NET_WM_WINDOW_OPACITY 32c -set _NET_WM_WINDOW_OPACITY ${0xFFFFFFFF}`,
      { timeout: 5000 }
    );
  } catch {
    // Best-effort cleanup — window may already be closed
  }
}
```

#### xprop Dependency Check

```typescript
function isXpropAvailable(): boolean {
  try {
    execSync('which xprop', { encoding: 'utf-8', timeout: 2000 });
    return true;
  } catch {
    return false;
  }
}
```

### Mode C: Both (Default — Combined)

When `vscode-glass.mode` is `"both"` (the default):

1. **Apply inner-glass FIRST** — inject CSS color tokens so panels have relative translucency
2. **Then apply window-opacity** — set `_NET_WM_WINDOW_OPACITY` so the desktop shows through
3. **On non-Linux platforms** — silently skip window-opacity, apply inner-glass only

This order matters: inner-glass ensures panel-to-panel depth even when the whole window is translucent.

---

## Architecture

```
┌──────────────────────────────────────────────────────────────┐
│                   VS Code Extension Host                     │
│                                                              │
│  ┌──────────────┐    ┌──────────────────────────────────┐   │
│  │  activation   │───▶│  SettingsManager                  │   │
│  │  (extension.ts)│   │  - reads vscode-glass.*           │   │
│  └──────────────┘    │  - validates mode + opacity        │   │
│                       │  - listens for changes             │   │
│                       └──────────┬───────────────────────┘   │
│                                  │                            │
│                       ┌──────────▼───────────────────────┐   │
│                       │  ModeRouter                       │   │
│                       │  - reads mode setting             │   │
│                       │  - checks platform (Linux?)       │   │
│                       │  - decides which engines to call   │   │
│                       └─────┬──────────────┬─────────────┘   │
│                             │              │                  │
│              ┌──────────────▼──┐   ┌───────▼──────────────┐  │
│              │ ColorTokenEngine │   │ WindowOpacityEngine  │  │
│              │ (inner-glass)    │   │ (xprop)              │  │
│              │ - resolves theme │   │ - discovers WID      │  │
│              │ - computes RGBA  │   │ - sets X11 atom      │  │
│              │ - writes config  │   │ - retry logic        │  │
│              └────────┬────────┘   │ - cleanup on deact.  │  │
│                       │            └───────┬──────────────┘  │
│              ┌────────▼────────┐           │                  │
│              │  ConfigWriter   │           │                  │
│              │  - writes to    │           │                  │
│              │    settings.json│           │                  │
│              └─────────────────┘           │                  │
│                                            │                  │
└────────────────────────────────────────────┼──────────────────┘
         │                         ▲         │
         ▼                         │         ▼
┌──────────────────┐    ┌──────────────────┐ ┌──────────────────┐
│ settings.json    │    │ onDidChangeCfg   │ │ X11 / XWayland   │
│ (persisted)      │    │ (reactive loop)  │ │ (OS compositor)  │
└──────────────────┘    └──────────────────┘ └──────────────────┘
```

### Mode Decision Flow

```typescript
type GlassMode = 'inner-glass' | 'window-opacity' | 'both';

interface GlassSettings {
  opacity: number;
  enabled: boolean;
  mode: GlassMode;
}

function readSettings(): GlassSettings {
  const config = vscode.workspace.getConfiguration('vscode-glass');
  return {
    opacity: Math.max(0.0, Math.min(1.0, config.get<number>('opacity', 0.9))),
    enabled: config.get<boolean>('enabled', true),
    mode: config.get<GlassMode>('mode', 'both'),
  };
}

async function applyGlassEffect(): Promise<void> {
  const settings = readSettings();

  if (!settings.enabled) {
    await removeGlassEffect();
    return;
  }

  const isLinux = process.platform === 'linux';
  const { mode, opacity } = settings;

  // Step 1: Determine which engines to activate
  const useInnerGlass = mode === 'inner-glass' || mode === 'both';
  const useWindowOpacity = (mode === 'window-opacity' || mode === 'both') && isLinux;

  // Step 2: Apply inner-glass FIRST (order matters for "both" mode)
  if (useInnerGlass) {
    await applyInnerGlass(opacity);
  }

  // Step 3: Apply window-opacity (Linux only)
  if (useWindowOpacity) {
    if (!isXpropAvailable()) {
      vscode.window.showWarningMessage(
        'vscode-glass: xprop not found. Install x11-utils for window opacity. Falling back to inner-glass only.'
      );
      // Fallback: ensure inner-glass is applied even if mode was "window-opacity"
      if (!useInnerGlass) {
        await applyInnerGlass(opacity);
      }
      return;
    }

    const windowInfo = discoverWindowId();
    if (windowInfo) {
      const success = setWindowOpacity(windowInfo.windowId, opacity);
      if (!success) {
        vscode.window.showWarningMessage(
          'vscode-glass: Failed to set window opacity via xprop.'
        );
      }
      // Cache the window ID for cleanup
      cachedWindowId = windowInfo.windowId;
    } else {
      vscode.window.showWarningMessage(
        'vscode-glass: Could not find VS Code window. Window opacity not applied.'
      );
    }
  }

  // Step 4: Non-Linux + window-opacity mode → silent fallback to inner-glass
  if ((mode === 'window-opacity' || mode === 'both') && !isLinux) {
    if (!useInnerGlass && mode === 'window-opacity') {
      // User explicitly chose window-opacity on non-Linux — warn + fallback
      vscode.window.showInformationMessage(
        'vscode-glass: Window opacity is Linux-only. Using inner-glass mode instead.'
      );
      await applyInnerGlass(opacity);
    }
    // "both" on non-Linux: inner-glass already applied above, window-opacity silently skipped
  }
}

async function removeGlassEffect(): Promise<void> {
  // Always attempt both cleanups — safe to call even if not active
  await removeInnerGlass();

  if (cachedWindowId) {
    restoreWindowOpacity(cachedWindowId);
    cachedWindowId = null;
  }
}

let cachedWindowId: string | null = null;
```

### Component Responsibilities

| Component             | Responsibility                                                                                          |
| --------------------- | ------------------------------------------------------------------------------------------------------- |
| `extension.ts`        | Extension entry point. Registers activation, deactivation, commands, and the configuration listener.    |
| `SettingsManager`     | Reads `vscode-glass.opacity`, `vscode-glass.mode`, validates ranges, provides typed access.             |
| `ModeRouter`          | Decides which engines to invoke based on `mode` setting and platform detection.                         |
| `ColorTokenEngine`    | Maps opacity float → alpha hex byte. Resolves base colors. Builds the full token map. (Inner-glass)    |
| `WindowOpacityEngine` | Discovers VS Code window ID via xprop, sets/restores `_NET_WM_WINDOW_OPACITY`. (Window-opacity)        |
| `ConfigWriter`        | Writes the computed `workbench.colorCustomizations` object via `workspace.getConfiguration().update()`. |

### Extension Lifecycle

#### 1. Activation (`activate`)

```typescript
import * as vscode from 'vscode';

export function activate(context: vscode.ExtensionContext): void {
  applyGlassEffect();

  const configListener = vscode.workspace.onDidChangeConfiguration((e) => {
    if (
      e.affectsConfiguration('vscode-glass') ||
      e.affectsConfiguration('workbench.colorTheme')
    ) {
      applyGlassEffect();
    }
  });

  const enableCmd = vscode.commands.registerCommand(
    'vscode-glass.enable',
    () => applyGlassEffect()
  );
  const disableCmd = vscode.commands.registerCommand(
    'vscode-glass.disable',
    () => removeGlassEffect()
  );

  context.subscriptions.push(configListener, enableCmd, disableCmd);
}

export function deactivate(): void {
  removeGlassEffect();
}
```

### Color Tokens to Modify

The following tokens control the background color of every major VS Code UI surface. All of these MUST be overridden for the inner-glass effect.

#### Core Editor

| Token                                  | UI Surface                                  | Default (Dark+) |
| -------------------------------------- | ------------------------------------------- | ---------------- |
| `editor.background`                    | Main editor area                            | `#1e1e1e`        |
| `editor.lineHighlightBackground`       | Current line highlight                      | `#2a2d2e`        |

#### Sidebar & Explorer

| Token                                  | UI Surface                                  | Default (Dark+) |
| -------------------------------------- | ------------------------------------------- | ---------------- |
| `sideBar.background`                   | Sidebar (explorer, search, etc.)            | `#252526`        |
| `sideBarSectionHeader.background`      | Section headers in sidebar                  | `#80808033`      |

#### Activity Bar

| Token                                  | UI Surface                                  | Default (Dark+) |
| -------------------------------------- | ------------------------------------------- | ---------------- |
| `activityBar.background`               | Left-most icon bar                          | `#333333`        |

#### Panel (Terminal, Output, Problems)

| Token                                  | UI Surface                                  | Default (Dark+) |
| -------------------------------------- | ------------------------------------------- | ---------------- |
| `panel.background`                     | Bottom panel area                           | `#1e1e1e`        |
| `panelSection.border`                  | Border between panel sections               | `#80808059`      |

#### Tabs

| Token                                  | UI Surface                                  | Default (Dark+) |
| -------------------------------------- | ------------------------------------------- | ---------------- |
| `tab.activeBackground`                 | Active tab                                  | `#1e1e1e`        |
| `tab.inactiveBackground`              | Inactive tabs                               | `#2d2d2d`        |
| `editorGroupHeader.tabsBackground`     | Tab bar container                           | `#252526`        |

#### Title Bar

| Token                                  | UI Surface                                  | Default (Dark+) |
| -------------------------------------- | ------------------------------------------- | ---------------- |
| `titleBar.activeBackground`            | Window title bar (active)                   | `#3c3c3c`        |
| `titleBar.inactiveBackground`          | Window title bar (inactive)                 | `#3c3c3c99`      |

#### Status Bar

| Token                                  | UI Surface                                  | Default (Dark+) |
| -------------------------------------- | ------------------------------------------- | ---------------- |
| `statusBar.background`                 | Bottom status bar                           | `#007acc`        |
| `statusBar.noFolderBackground`         | Status bar when no folder open              | `#68217a`        |
| `statusBar.debuggingBackground`        | Status bar during debugging                 | `#cc6633`        |

#### Input & Dropdown Controls

| Token                                  | UI Surface                                  | Default (Dark+) |
| -------------------------------------- | ------------------------------------------- | ---------------- |
| `input.background`                     | Input fields (search, settings)             | `#3c3c3c`        |
| `dropdown.background`                  | Dropdown menus                              | `#3c3c3c`        |

#### Command Palette & Quick Input

| Token                                  | UI Surface                                  | Default (Dark+) |
| -------------------------------------- | ------------------------------------------- | ---------------- |
| `quickInput.background`                | Command palette background                  | `#252526`        |

#### Breadcrumb & Minimap

| Token                                  | UI Surface                                  | Default (Dark+) |
| -------------------------------------- | ------------------------------------------- | ---------------- |
| `breadcrumb.background`                | Breadcrumb navigation bar                   | `#1e1e1e`        |
| `minimap.background`                   | Minimap background                          | `#1e1e1e`        |

#### Notifications

| Token                                  | UI Surface                                  | Default (Dark+) |
| -------------------------------------- | ------------------------------------------- | ---------------- |
| `notifications.background`             | Notification toast background               | `#252526`        |
| `notificationCenterHeader.background`  | Notification center header                  | `#303031`        |

#### Peek View

| Token                                  | UI Surface                                  | Default (Dark+) |
| -------------------------------------- | ------------------------------------------- | ---------------- |
| `peekViewEditor.background`            | Peek view editor area                       | `#001f33`        |
| `peekViewResult.background`            | Peek view results list                      | `#252526`        |

#### Terminal

| Token                                  | UI Surface                                  | Default (Dark+) |
| -------------------------------------- | ------------------------------------------- | ---------------- |
| `terminal.background`                  | Integrated terminal background              | `#1e1e1e`        |

#### Debug Tool Bar

| Token                                  | UI Surface                                  | Default (Dark+) |
| -------------------------------------- | ------------------------------------------- | ---------------- |
| `debugToolBar.background`              | Floating debug toolbar                      | `#333333`        |

#### Scrollbar

| Token                                  | UI Surface                                  | Default (Dark+) |
| -------------------------------------- | ------------------------------------------- | ---------------- |
| `scrollbarSlider.background`           | Scrollbar slider (default)                  | `#79797966`      |
| `scrollbarSlider.hoverBackground`      | Scrollbar slider (hover)                    | `#646464b3`      |
| `scrollbarSlider.activeBackground`     | Scrollbar slider (active/dragging)          | `#bfbfbf66`      |

#### Complete Token Map (Code)

```typescript
const GLASS_TOKENS: Record<string, string> = {
  // Core editor
  'editor.background':                   '#1e1e1e',
  'editor.lineHighlightBackground':      '#2a2d2e',

  // Sidebar
  'sideBar.background':                  '#252526',
  'sideBarSectionHeader.background':     '#808080',

  // Activity bar
  'activityBar.background':              '#333333',

  // Panel (terminal, output, problems)
  'panel.background':                    '#1e1e1e',

  // Tabs
  'tab.activeBackground':                '#1e1e1e',
  'tab.inactiveBackground':              '#2d2d2d',
  'editorGroupHeader.tabsBackground':    '#252526',

  // Title bar
  'titleBar.activeBackground':           '#3c3c3c',
  'titleBar.inactiveBackground':         '#3c3c3c',

  // Status bar
  'statusBar.background':                '#007acc',
  'statusBar.noFolderBackground':        '#68217a',
  'statusBar.debuggingBackground':       '#cc6633',

  // Input & dropdown
  'input.background':                    '#3c3c3c',
  'dropdown.background':                 '#3c3c3c',

  // Command palette
  'quickInput.background':               '#252526',

  // Breadcrumb & minimap
  'breadcrumb.background':               '#1e1e1e',
  'minimap.background':                  '#1e1e1e',

  // Notifications
  'notifications.background':            '#252526',
  'notificationCenterHeader.background': '#303031',

  // Peek view
  'peekViewEditor.background':           '#001f33',
  'peekViewResult.background':           '#252526',

  // Terminal
  'terminal.background':                 '#1e1e1e',

  // Debug
  'debugToolBar.background':             '#333333',

  // Scrollbar
  'scrollbarSlider.background':          '#797979',
  'scrollbarSlider.hoverBackground':     '#646464',
  'scrollbarSlider.activeBackground':    '#bfbfbf',
};
```

### Settings Schema

The extension contributes the following configuration to `package.json`:

```jsonc
{
  "contributes": {
    "configuration": {
      "title": "Glass Transparency",
      "properties": {
        "vscode-glass.enabled": {
          "type": "boolean",
          "default": true,
          "description": "Enable or disable the glass transparency effect.",
          "order": 0
        },
        "vscode-glass.mode": {
          "type": "string",
          "enum": ["inner-glass", "window-opacity", "both"],
          "enumDescriptions": [
            "CSS color token injection — panels become semi-transparent relative to each other. Desktop wallpaper does NOT show through. Works on all platforms.",
            "OS-level window opacity via xprop — entire window becomes translucent, desktop shows through. Linux/XWayland only (requires x11-utils).",
            "Apply inner-glass first, then window-opacity. On non-Linux, silently falls back to inner-glass only."
          ],
          "default": "both",
          "description": "Transparency mode. 'inner-glass' for CSS-only panel transparency, 'window-opacity' for OS-level window transparency (Linux only), or 'both' to combine them.",
          "order": 1
        },
        "vscode-glass.opacity": {
          "type": "number",
          "minimum": 0.1,
          "maximum": 1.0,
          "default": 0.9,
          "description": "Controls the opacity level. 1.0 = fully opaque, 0.1 = nearly transparent. Applied to whichever mode is active.",
          "order": 2
        }
      }
    },
    "commands": [
      {
        "command": "vscode-glass.enable",
        "title": "Glass: Enable Transparency"
      },
      {
        "command": "vscode-glass.disable",
        "title": "Glass: Disable Transparency"
      }
    ]
  }
}
```

### Reactive Updates

When the user changes any `vscode-glass.*` setting in `settings.json` or via the Settings UI:

1. `onDidChangeConfiguration` fires.
2. The listener checks `e.affectsConfiguration('vscode-glass')`.
3. `applyGlassEffect()` re-reads mode, opacity, and enabled state.
4. The `ModeRouter` determines which engines to invoke based on the new settings + platform.
5. For inner-glass: recalculates all RGBA values and writes updated `workbench.colorCustomizations` — applied **instantly**, no reload required.
6. For window-opacity: re-discovers window ID (if not cached) and sets the new `_NET_WM_WINDOW_OPACITY` value — applied **instantly** by the compositor.

The same reactive path handles theme changes (`workbench.colorTheme`), allowing the extension to re-resolve base colors when the user switches themes.

### Fallback Behavior Matrix

| Mode              | Platform  | xprop available? | Behavior                                                            |
| ----------------- | --------- | ---------------- | ------------------------------------------------------------------- |
| `inner-glass`     | Any       | N/A              | Apply CSS color tokens only                                         |
| `window-opacity`  | Linux     | Yes              | Apply xprop only                                                    |
| `window-opacity`  | Linux     | No               | Warning → fallback to inner-glass                                   |
| `window-opacity`  | Non-Linux | N/A              | Info message → fallback to inner-glass                              |
| `both`            | Linux     | Yes              | Apply inner-glass FIRST, then xprop                                 |
| `both`            | Linux     | No               | Warning → inner-glass only                                          |
| `both`            | Non-Linux | N/A              | Inner-glass only (silent — no warning, this is expected behavior)   |

---

## Alternatives Considered

### Rejected: Electron `BrowserWindow.setOpacity()`

**How it works**: Access the Electron `BrowserWindow` instance via `require('electron').remote.getCurrentWindow()` and call `setOpacity(value)`.

**Why rejected**:

1. **Affects EVERYTHING**: `setOpacity()` applies to the entire window — text, icons, cursors, scrollbars all become transparent. At opacity 0.7, code becomes nearly unreadable.
2. **`remote` module disabled**: VS Code disables Electron's `remote` module for security. Accessing it requires patching VS Code internals.
3. **Wayland compatibility**: `setOpacity()` relies on the OS window manager and behavior varies by compositor.
4. **"Corrupt installation" warning**: Any approach that modifies VS Code's internal files triggers a persistent warning banner.

### Rejected: CSS Injection via Monkey-Patching

**How it works**: Inject a `<style>` tag into VS Code's main HTML file (`workbench.html`) or load custom CSS via `--enable-proposed-api`.

**Why rejected**:

1. File patching breaks on every VS Code update and triggers "corrupt installation" warnings.
2. VS Code's CSP blocks inline styles and arbitrary CSS loading.
3. Maintenance burden: every release can change DOM structure, class names, or CSP rules.
4. Perceived as unsafe by marketplace reviewers.

### Rejected: Custom CSS & JS Loader Pattern

**How it works**: Modifies VS Code's bootstrap files to load custom CSS (like the popular "Custom CSS and JS Loader" extension).

**Why rejected**:

1. Requires admin/sudo privileges.
2. Triggers "corrupt installation" warning.
3. Not compatible with VSCodium Flatpak/AppImage (read-only install).
4. Overkill — `workbench.colorCustomizations` already provides CSS token injection, and xprop provides OS-level opacity.

---

## Drawbacks

### 1. Window-Opacity Affects Text

In `window-opacity` and `both` modes, the xprop approach makes the ENTIRE window translucent — including text, icons, and cursors. At 85–90% opacity this is tolerable, but below 80% readability degrades significantly.

> **Mitigation**: The `inner-glass` mode exists for users who want background-only transparency. The `both` mode combines the best of both — inner-glass provides panel depth differentiation even when the whole window is translucent.

### 2. Linux/XWayland Only for Window-Opacity

`xprop` and `_NET_WM_WINDOW_OPACITY` are X11 concepts. Window-opacity mode does not work on native Wayland (without XWayland), macOS, or Windows.

> **Mitigation**: Silent fallback to inner-glass on unsupported platforms. Inner-glass works everywhere. Future versions could explore platform-specific alternatives (e.g., `SetLayeredWindowAttributes` on Windows, `NSWindow.alphaValue` on macOS).

### 3. External Dependency (`x11-utils`)

Window-opacity mode requires the `xprop` command, which comes from the `x11-utils` package. Not all Linux installations have it by default.

> **Mitigation**: Check for `xprop` availability at activation. Show a clear warning with install instructions (`sudo apt install x11-utils`) if missing. Graceful fallback to inner-glass.

### 4. Theme Color Hardcoding

The `GLASS_TOKENS` map contains hardcoded default colors from the Dark+ theme. If the user is using a different theme, the glass effect overrides their theme's colors with Dark+ defaults + alpha.

> **Mitigation**: Ship dark and light default palettes, select based on `activeColorTheme.kind`. Future: read theme JSON files from disk for exact color resolution.

### 5. Settings Pollution

The extension writes to `workbench.colorCustomizations` in the user's global `settings.json`, intermingling glass overrides with manual color customizations.

> **Mitigation**: Track owned tokens. On deactivation, remove ONLY managed tokens, preserving user customizations.

---

## Adoption / Migration

### For New Users

1. Install `vscode-glass` from the VS Code marketplace (or Open VSX for VSCodium).
2. The extension activates automatically and applies the default mode (`both`) at opacity `0.9`.
3. On Linux with `x11-utils`: full dual-mode transparency. On other platforms: inner-glass only.
4. Adjust `vscode-glass.mode` and `vscode-glass.opacity` in settings to taste.

### For Existing Users of CSS-Patching Extensions

1. Uninstall the CSS-patching extension (e.g., "Custom CSS and JS Loader").
2. Run "Revert to default settings" to fix "corrupt installation" warnings.
3. Install `vscode-glass`.
4. No migration of settings — fresh start.

### Uninstallation

1. Run `Glass: Disable Transparency` command (or set `vscode-glass.enabled: false`).
2. Uninstall the extension.
3. The extension cleans up `workbench.colorCustomizations` AND restores `_NET_WM_WINDOW_OPACITY` on deactivation. If cleanup didn't run (e.g., force-quit), the user can manually remove entries or run `xprop -id $WID -f _NET_WM_WINDOW_OPACITY 32c -set _NET_WM_WINDOW_OPACITY 4294967295`.

---

## Open Questions

- [ ] **Q1: Theme color resolution** — Can we read the active theme's background colors programmatically via the extension API, or do we need to parse the theme JSON from the filesystem?

- [ ] **Q2: Workspace vs. Global scope** — Should the glass effect be applied globally (`ConfigurationTarget.Global`) or per-workspace?

- [ ] **Q3: Minimum opacity safety** — Should we enforce a minimum opacity of 0.1, or allow 0.0 for users who know what they're doing?

- [ ] **Q4: Extension state persistence** — Should we store the list of managed tokens and cached window ID in `context.globalState` for reliable cleanup?

- [ ] **Q5: Light theme support** — Do we need to ship a Light+ palette immediately for v1, or is dark-only acceptable?

- [ ] **Q6: Window ID caching strategy** — If VS Code is relaunched (new PID, new window ID), the cached `windowId` is stale. Should we re-discover on every `applyGlassEffect()` call, or listen for window focus events?

- [ ] **Q7: Multiple VS Code windows** — `xprop -root _NET_CLIENT_LIST` may return multiple windows with WM_CLASS "Code". Should we apply opacity to ALL of them or only the focused one?

- [ ] **Q8: Native Wayland support** — On pure Wayland (no XWayland), `xprop` does not work. Are there compositor-specific protocols (e.g., KWin scripts, `wlr-layer-shell`) we could explore for v2?

---

## References

- [VS Code Theme Color Reference](https://code.visualstudio.com/api/references/theme-color) — Complete list of workbench color tokens.
- [VS Code Extension API — Configuration](https://code.visualstudio.com/api/references/vscode-api#workspace.getConfiguration) — Programmatic settings access.
- [Electron BrowserWindow API](https://www.electronjs.org/docs/latest/api/browser-window) — Window opacity and transparency options.
- [CSS Color Module Level 4 — `#RRGGBBAA` notation](https://www.w3.org/TR/css-color-4/#hex-notation) — 8-digit hex color specification.
- [xprop manual](https://www.x.org/releases/X11R7.5/doc/man/man1/xprop.1.html) — X11 property utility for window manipulation.
- [_NET_WM_WINDOW_OPACITY spec](https://specifications.freedesktop.org/wm-spec/latest/) — EWMH window manager hints for opacity.
