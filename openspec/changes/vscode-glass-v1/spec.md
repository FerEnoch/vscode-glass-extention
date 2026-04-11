# Spec: vscode-glass v1 — Dual-Mode Editor Transparency

**RFC 2119 keywords apply throughout: MUST, SHALL, SHOULD, MAY**

---

## 1. Extension Activation

### REQ-ACT-01: Automatic Activation
The extension MUST activate automatically on VS Code start via the `onStartupFinished` activation event.

### REQ-ACT-02: Activation Gate
On activation, the extension MUST read `vscode-glass.enabled`. If `false`, it SHALL NOT apply any transparency and SHALL NOT invoke `xprop`.

### REQ-ACT-03: Activation Sequence
When `vscode-glass.enabled = true`, the extension MUST:
1. Read all three settings (`opacity`, `mode`, `enabled`)
2. Invoke `glassManager.apply(config)` with the resolved config
3. Register an `onDidChangeConfiguration` listener for the `vscode-glass` namespace

**Scenario ACT-01 — Happy path activation**
```
Given VS Code starts with vscode-glass.enabled = true, mode = "both", opacity = 0.9
When the extension activates
Then inner-glass tokens are applied with alpha 0xe6 (≈90%)
And xprop sets _NET_WM_WINDOW_OPACITY = 3865470566 on the VS Code window
```

**Scenario ACT-02 — Activation with enabled = false**
```
Given VS Code starts with vscode-glass.enabled = false
When the extension activates
Then no workbench.colorCustomizations are written
And xprop is never called
```

---

## 2. `inner-glass` Mode

### REQ-INNER-01: Token List
The extension MUST apply alpha-modified colors to ALL of the following `workbench.colorCustomizations` tokens:
- `editor.background`
- `sideBar.background`
- `sideBarSectionHeader.background`
- `activityBar.background`
- `panel.background`
- `statusBar.background`
- `statusBar.noFolderBackground`
- `statusBar.debuggingBackground`
- `tab.activeBackground`
- `tab.inactiveBackground`
- `tab.unfocusedActiveBackground`
- `tab.unfocusedInactiveBackground`
- `editorGroupHeader.tabsBackground`
- `editorGroupHeader.noTabsBackground`
- `titleBar.activeBackground`
- `titleBar.inactiveBackground`
- `terminal.background`
- `notifications.background`
- `notificationCenter.border` (MAY be omitted if no visual impact)
- `editorPane.background`
- `breadcrumb.background`

### REQ-INNER-02: Alpha Algorithm
The alpha byte MUST be computed as:
```
alphaByte = Math.round(opacity * 255)
alphaHex  = alphaByte.toString(16).padStart(2, '0').toLowerCase()
```
The resulting color MUST be `baseColor + alphaHex` where `baseColor` is the 6-digit hex of the token's resolved base color.

### REQ-INNER-03: Base Color Source
The extension SHOULD use the active theme's background color as `baseColor`. If the active theme color cannot be resolved, the extension MUST fall back to `#1e1e1e` (VS Code dark default).

### REQ-INNER-04: Settings Scope
All `workbench.colorCustomizations` keys MUST be written to **User** settings scope (`ConfigurationTarget.Global`), NOT workspace scope, to ensure the effect applies to all workspaces.

**Scenario INNER-01 — Apply inner-glass at 80% opacity**
```
Given mode = "inner-glass", opacity = 0.8
When glassManager.apply() is called
Then workspace.getConfiguration("workbench").update("colorCustomizations", ...) is called
And editor.background = baseColor + "cc"   (0.8 × 255 = 204 = 0xcc)
And all 20 tokens are present in the update
```

**Scenario INNER-02 — Opacity boundary: minimum**
```
Given opacity = 0.1
When inner-glass is applied
Then alphaByte = Math.round(0.1 * 255) = 26 = 0x1a
And all tokens end with "1a"
```

**Scenario INNER-03 — Opacity boundary: maximum**
```
Given opacity = 1.0
When inner-glass is applied
Then alphaByte = 255 = 0xff
And all tokens end with "ff" (fully opaque, no visual change)
```

---

## 3. `window-opacity` Mode

### REQ-WIN-01: Platform Guard
The `window-opacity` module MUST check `process.platform === 'linux'` before any xprop invocation. On non-Linux platforms, it SHALL silently no-op and log a debug message.

### REQ-WIN-02: xprop Availability Check
Before the first xprop call, the extension MUST verify that `xprop` is available in PATH using `which xprop` or equivalent. If not found, it SHALL show a VS Code warning notification:
> "vscode-glass: `xprop` not found. Install with: `sudo apt install x11-utils`. Window opacity disabled."

### REQ-WIN-03: Window ID Discovery
The extension MUST discover VS Code window IDs by:
1. Running `xprop -root _NET_CLIENT_LIST` to get all X11 window IDs
2. For each window ID, running `xprop -id $WID WM_CLASS`
3. Matching `WM_CLASS` against `"code"` OR `"vscodium"` (case-insensitive)

### REQ-WIN-04: Multiple Windows
If multiple windows match, the extension MUST apply opacity to ALL matching windows.

### REQ-WIN-05: Opacity VALUE Computation
The opacity UINT32 value MUST be computed as:
```
value = Math.round(opacity * 0xFFFFFFFF)
```

### REQ-WIN-06: xprop Set Command
The xprop command MUST be:
```
xprop -id {WID} -f _NET_WM_WINDOW_OPACITY 32c -set _NET_WM_WINDOW_OPACITY {VALUE}
```

### REQ-WIN-07: Retry Logic
If the window is not found on first attempt, the extension MUST retry up to 3 times with 500ms delay between attempts before reporting failure.

### REQ-WIN-08: Failure Handling
If after all retries no window is found, the extension SHALL log the error and show a VS Code information message. The extension MUST remain active (inner-glass still applies if mode = "both").

### REQ-WIN-09: Cleanup / Restore
On `cleanup()`, the extension MUST restore full opacity by setting `_NET_WM_WINDOW_OPACITY = 0xFFFFFFFF` (i.e., `4294967295`).

**Scenario WIN-01 — Apply window opacity at 90%**
```
Given mode = "window-opacity", opacity = 0.9, Linux, xprop installed
When glassManager.apply() is called
Then xprop -root _NET_CLIENT_LIST is executed
And for each matching WM_CLASS window, xprop sets VALUE = Math.round(0.9 * 0xFFFFFFFF) = 3865470566
```

**Scenario WIN-02 — xprop not installed**
```
Given xprop is not in PATH
When window-opacity module activates
Then no xprop commands are run
And a VS Code warning notification is shown with install instructions
And if mode = "both", inner-glass still applies
```

**Scenario WIN-03 — Window not found on first try (race condition)**
```
Given VS Code window not yet registered with X11
When discover() is called
Then attempt 1 finds no matching window → wait 500ms
Then attempt 2 finds no matching window → wait 500ms  
Then attempt 3 finds the window → apply opacity
```

**Scenario WIN-04 — Window not found after all retries**
```
Given window never registers (e.g., headless CI)
When all 3 attempts fail
Then an info message is shown: "vscode-glass: Could not find VS Code window via xprop"
And extension remains active (other modes still apply)
```

**Scenario WIN-05 — Non-Linux platform**
```
Given process.platform = "win32" or "darwin"
When window-opacity.apply() is called
Then no shell commands are executed
And no error or warning is shown
```

**Scenario WIN-06 — Multiple VS Code windows**
```
Given two VSCodium windows open with WM_CLASS "vscodium"
When discover() runs
Then both window IDs are found
And xprop is called for BOTH windows
And both windows become transparent
```

---

## 4. `both` Mode and Fallback

### REQ-BOTH-01: Execution Order
In `both` mode, `inner-glass` MUST be applied BEFORE `window-opacity`.

### REQ-BOTH-02: Independent Failures
A failure in `window-opacity` (xprop not found, window not found) MUST NOT prevent `inner-glass` from being applied.

### REQ-BOTH-03: Default Mode
`vscode-glass.mode` defaults to `"both"`.

**Scenario BOTH-01 — both mode, Linux, xprop available**
```
Given mode = "both", opacity = 0.85, Linux, xprop installed
When glassManager.apply() is called
Then inner-glass tokens are applied first
Then window-opacity xprop command is executed
And both effects are visible
```

**Scenario BOTH-02 — both mode, Linux, xprop missing**
```
Given mode = "both", opacity = 0.85, Linux, xprop NOT installed
When glassManager.apply() is called
Then inner-glass tokens are applied (succeeds)
Then window-opacity logs error and shows warning (fails gracefully)
And the extension remains active with inner-glass effect only
```

---

## 5. Settings Change Reactivity

### REQ-CFG-01: Change Listener
The extension MUST register `vscode.workspace.onDidChangeConfiguration` on activation.

### REQ-CFG-02: Affected Settings
The listener MUST respond to changes in `vscode-glass.opacity`, `vscode-glass.mode`, and `vscode-glass.enabled`.

### REQ-CFG-03: Re-apply on Change
When any `vscode-glass.*` setting changes AND `enabled = true`, the extension MUST call `glassManager.apply(newConfig)` immediately.

### REQ-CFG-04: Restore on Disable via Config
When `vscode-glass.enabled` changes from `true` to `false`, the extension MUST call `glassManager.cleanup()`.

**Scenario CFG-01 — Opacity slider change**
```
Given extension active with opacity = 0.9
When user changes opacity to 0.7 in settings
Then glassManager.apply() is called with opacity = 0.7
And colorCustomizations are updated with new alpha values
And xprop is called with new VALUE (if mode includes window-opacity)
```

**Scenario CFG-02 — Mode change from inner-glass to both**
```
Given mode = "inner-glass", active
When user changes mode to "both"
Then glassManager.apply() is called with mode = "both"
And window-opacity is also applied (if Linux)
```

---

## 6. `vscode-glass.enabled = false` → Restore Defaults

### REQ-DIS-01: Full Cleanup on Disable
When `vscode-glass.enabled` is set to `false`, the extension MUST:
1. Remove all injected keys from `workbench.colorCustomizations` (User scope)
2. Restore `_NET_WM_WINDOW_OPACITY = 0xFFFFFFFF` on all affected windows

### REQ-DIS-02: Idempotent Restore
Calling `cleanup()` multiple times MUST be safe (idempotent). No error if already restored.

**Scenario DIS-01 — User disables extension via setting**
```
Given extension active with inner-glass + window-opacity applied
When user sets vscode-glass.enabled = false in settings
Then all workbench.colorCustomizations injected keys are removed
And xprop restores opacity to 0xFFFFFFFF
And VS Code returns to original appearance
```

---

## 7. Extension Deactivate → Cleanup

### REQ-DEACT-01: Cleanup on Deactivate
The `deactivate()` function MUST call `glassManager.cleanup()`.

### REQ-DEACT-02: Synchronous Cleanup for Colors
`innerGlass.restore()` MUST be synchronous (it uses the VS Code API synchronously).

### REQ-DEACT-03: Best-Effort Cleanup for xprop
`windowOpacity.restore()` SHOULD attempt xprop restore but MAY fail gracefully if xprop is unavailable (extension is being uninstalled or VS Code is shutting down).

**Scenario DEACT-01 — Extension disabled from Extensions panel**
```
Given extension installed and active with both modes applied
When user disables extension from the Extensions panel
Then deactivate() is called
Then glassManager.cleanup() runs
And colorCustomizations keys are removed
And xprop restores full opacity
```

---

## 8. Error Handling

### REQ-ERR-01: xprop Not Found
The extension MUST catch `ENOENT` errors from `child_process.exec` when xprop is missing and surface a user-friendly VS Code warning message.

### REQ-ERR-02: xprop Command Failure
If `xprop` exits with a non-zero code, the extension MUST log the stderr output and show an info message. It SHALL NOT crash or throw unhandled exceptions.

### REQ-ERR-03: No Window Found
If window discovery finds no matching windows after all retries, the extension SHALL show an info notification and log the failure. It MUST NOT throw.

### REQ-ERR-04: Settings Write Failure
If `workspace.getConfiguration().update()` rejects, the extension MUST catch the error, log it, and show an error notification.

**Scenario ERR-01 — xprop exits with error code**
```
Given xprop is installed but fails (e.g., no DISPLAY)
When xprop command exits with code != 0
Then error is logged to console.error
And VS Code info notification is shown
And extension continues running
```

---

## 9. Multiple VS Code Windows

(Covered by REQ-WIN-04 and Scenario WIN-06)

### REQ-MULTI-01: Inner Glass Scope
`workbench.colorCustomizations` is stored in User settings (global), so it applies to ALL VS Code windows automatically. No per-window inner-glass logic is needed.

### REQ-MULTI-02: Window Opacity Per Window
`xprop` MUST be applied independently to each discovered window ID. The extension MUST apply to ALL windows matching the WM_CLASS filter.

---

## 10. Color Token Restoration on Disable/Deactivate

### REQ-RESTORE-01: Track Injected Keys
The `inner-glass` module MUST track which keys it injected into `workbench.colorCustomizations` in memory.

### REQ-RESTORE-02: Selective Remove
On restore, the extension MUST remove ONLY the keys it injected, preserving any pre-existing user customizations for other tokens.

### REQ-RESTORE-03: Pre-existing Values
Before writing, the extension SHOULD read existing `workbench.colorCustomizations` and merge its tokens in (not replace the entire object).

**Scenario RESTORE-01 — User had pre-existing colorCustomizations**
```
Given user has "editor.tokenColorCustomizations" and "editor.lineHighlightBackground" set
When inner-glass applies its tokens
Then existing keys are preserved
When inner-glass restores
Then only vscode-glass-injected keys are removed
And user's pre-existing customizations remain intact
```
