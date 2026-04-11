# Design: vscode-glass v1 — Technical Architecture

---

## Architecture Overview

The extension is a classic VS Code command/settings-driven extension with no webview or language server. It has a single activation entry point (`extension.ts`) and is decomposed into focused single-responsibility modules.

```
activate()
  → config.read()
  → glassManager.apply(config)
      → if mode includes "inner-glass":
            innerGlass.apply(opacity)
      → if mode includes "window-opacity" && process.platform === 'linux':
            windowOpacity.apply(opacity)
onDidChangeConfiguration (vscode-glass.*)
  → config.read()
  → if enabled: glassManager.apply(newConfig)
  → if !enabled: glassManager.cleanup()
deactivate()
  → glassManager.cleanup()
      → innerGlass.restore()
      → windowOpacity.restore()
```

---

## Module Structure

```
vscode-glass/
├── src/
│   ├── extension.ts          # activate() / deactivate() — VS Code lifecycle
│   ├── glass-manager.ts      # Orchestrates both modes; owns cleanup contract
│   ├── inner-glass.ts        # workbench.colorCustomizations injection/restore
│   ├── window-opacity.ts     # xprop shell: discover + set + restore
│   ├── config.ts             # Settings reader; typed GlassConfig interface
│   └── color-utils.ts        # Pure: opacity→hex, hex validation, merge utils
├── test/
│   ├── suite/
│   │   ├── inner-glass.test.ts
│   │   ├── window-opacity.test.ts
│   │   ├── config.test.ts
│   │   └── color-utils.test.ts
│   └── runTest.ts
├── package.json
├── tsconfig.json
├── .eslintrc.json
└── .vscodeignore
```

---

## Key Algorithms (TypeScript)

### 1. opacity → alpha hex conversion (`color-utils.ts`)

```typescript
export function opacityToAlphaHex(opacity: number): string {
  const clamped = Math.min(1.0, Math.max(0.1, opacity));
  const alphaByte = Math.round(clamped * 255);
  return alphaByte.toString(16).padStart(2, '0').toLowerCase();
}

export function applyAlpha(baseColor: string, opacity: number): string {
  // baseColor must be 6-digit hex WITHOUT '#', e.g. "1e1e1e"
  const alpha = opacityToAlphaHex(opacity);
  return `#${baseColor}${alpha}`;
}

export function mergeColorCustomizations(
  existing: Record<string, string>,
  injected: Record<string, string>
): Record<string, string> {
  return { ...existing, ...injected };
}

export function removeInjectedKeys(
  existing: Record<string, string>,
  injectedKeys: string[]
): Record<string, string> {
  const result = { ...existing };
  for (const key of injectedKeys) {
    delete result[key];
  }
  return result;
}
```

### 2. xprop window ID discovery (`window-opacity.ts`)

```typescript
import { exec } from 'child_process';
import { promisify } from 'util';

const execAsync = promisify(exec);

const WM_CLASS_PATTERNS = ['code', 'vscodium'];

async function discoverWindowIds(): Promise<string[]> {
  const { stdout } = await execAsync('xprop -root _NET_CLIENT_LIST');
  // Output: "_NET_CLIENT_LIST(WINDOW): window id # 0x1800004, 0x1800006, ..."
  const idMatches = stdout.match(/0x[0-9a-fA-F]+/g);
  if (!idMatches) return [];

  const windowIds: string[] = [];
  for (const wid of idMatches) {
    try {
      const { stdout: classOut } = await execAsync(`xprop -id ${wid} WM_CLASS`);
      const lc = classOut.toLowerCase();
      if (WM_CLASS_PATTERNS.some(p => lc.includes(p))) {
        windowIds.push(wid);
      }
    } catch {
      // window may have closed; skip
    }
  }
  return windowIds;
}
```

### 3. Retry logic with backoff (`window-opacity.ts`)

```typescript
async function discoverWithRetry(
  maxAttempts = 3,
  delayMs = 500
): Promise<string[]> {
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const ids = await discoverWindowIds();
    if (ids.length > 0) return ids;
    if (attempt < maxAttempts) {
      await new Promise(res => setTimeout(res, delayMs));
    }
  }
  return [];
}
```

### 4. xprop set opacity (`window-opacity.ts`)

```typescript
function opacityToXpropValue(opacity: number): number {
  return Math.round(opacity * 0xFFFFFFFF);
}

async function setWindowOpacity(wid: string, opacity: number): Promise<void> {
  const value = opacityToXpropValue(opacity);
  await execAsync(
    `xprop -id ${wid} -f _NET_WM_WINDOW_OPACITY 32c -set _NET_WM_WINDOW_OPACITY ${value}`
  );
}
```

### 5. Inner-glass apply/restore (`inner-glass.ts`)

```typescript
import * as vscode from 'vscode';
import { applyAlpha, mergeColorCustomizations, removeInjectedKeys } from './color-utils';

const BASE_COLOR = '1e1e1e'; // Fallback dark theme base

const GLASS_TOKENS = [
  'editor.background',
  'sideBar.background',
  'sideBarSectionHeader.background',
  'activityBar.background',
  'panel.background',
  'statusBar.background',
  'statusBar.noFolderBackground',
  'statusBar.debuggingBackground',
  'tab.activeBackground',
  'tab.inactiveBackground',
  'tab.unfocusedActiveBackground',
  'tab.unfocusedInactiveBackground',
  'editorGroupHeader.tabsBackground',
  'editorGroupHeader.noTabsBackground',
  'titleBar.activeBackground',
  'titleBar.inactiveBackground',
  'terminal.background',
  'notifications.background',
  'editorPane.background',
  'breadcrumb.background',
];

export async function apply(opacity: number): Promise<void> {
  const config = vscode.workspace.getConfiguration('workbench');
  const existing = config.get<Record<string, string>>('colorCustomizations') ?? {};

  const injected: Record<string, string> = {};
  for (const token of GLASS_TOKENS) {
    injected[token] = applyAlpha(BASE_COLOR, opacity);
  }

  const merged = mergeColorCustomizations(existing, injected);
  await config.update('colorCustomizations', merged, vscode.ConfigurationTarget.Global);
}

export async function restore(): Promise<void> {
  const config = vscode.workspace.getConfiguration('workbench');
  const existing = config.get<Record<string, string>>('colorCustomizations') ?? {};
  const cleaned = removeInjectedKeys(existing, GLASS_TOKENS);
  // If cleaned is empty, set to undefined to remove the key entirely
  const value = Object.keys(cleaned).length > 0 ? cleaned : undefined;
  await config.update('colorCustomizations', value, vscode.ConfigurationTarget.Global);
}
```

### 6. Config reading (`config.ts`)

```typescript
import * as vscode from 'vscode';

export type GlassMode = 'inner-glass' | 'window-opacity' | 'both';

export interface GlassConfig {
  enabled: boolean;
  opacity: number;
  mode: GlassMode;
}

export function readConfig(): GlassConfig {
  const cfg = vscode.workspace.getConfiguration('vscode-glass');
  return {
    enabled: cfg.get<boolean>('enabled', true),
    opacity: cfg.get<number>('opacity', 0.9),
    mode: cfg.get<GlassMode>('mode', 'both'),
  };
}
```

### 7. Glass Manager orchestration (`glass-manager.ts`)

```typescript
import * as innerGlass from './inner-glass';
import * as windowOpacity from './window-opacity';
import { GlassConfig } from './config';

export async function apply(config: GlassConfig): Promise<void> {
  if (!config.enabled) {
    await cleanup();
    return;
  }

  const applyInner = config.mode === 'inner-glass' || config.mode === 'both';
  const applyWindow = (config.mode === 'window-opacity' || config.mode === 'both')
    && process.platform === 'linux';

  if (applyInner) {
    await innerGlass.apply(config.opacity);
  }
  if (applyWindow) {
    await windowOpacity.apply(config.opacity);
  }
}

export async function cleanup(): Promise<void> {
  await innerGlass.restore();
  if (process.platform === 'linux') {
    await windowOpacity.restore();
  }
}
```

---

## Data Flow Diagram (ASCII)

```
┌──────────────────────────────────────────────────────────┐
│                    VS Code Extension Host                 │
│                                                          │
│  extension.ts                                            │
│  ┌──────────────────────────────────────────────────┐   │
│  │ activate()                                        │   │
│  │   ├─ config.readConfig() ──────────────┐         │   │
│  │   │                                   ▼         │   │
│  │   │                         GlassConfig {        │   │
│  │   │                           enabled,           │   │
│  │   │                           opacity,           │   │
│  │   │                           mode               │   │
│  │   │                         }                    │   │
│  │   │                                   │         │   │
│  │   └─ glassManager.apply(config) ◄─────┘         │   │
│  │        │                                         │   │
│  │        ├─ [inner-glass / both] ──────────────────┼──►│
│  │        │   innerGlass.apply(opacity)             │   │
│  │        │   └─ vscode.workspace.getConfiguration  │   │
│  │        │      .update("colorCustomizations",..   │   │
│  │        │       ConfigurationTarget.Global)        │   │
│  │        │                                         │   │
│  │        └─ [window-opacity / both, Linux] ─────── │──►│
│  │            windowOpacity.apply(opacity)           │   │
│  │            ├─ discoverWithRetry()                 │   │
│  │            │   └─ exec("xprop -root ...")         │   │
│  │            │   └─ exec("xprop -id $WID WM_CLASS") │   │
│  │            └─ setWindowOpacity(wid, opacity)      │   │
│  │                └─ exec("xprop -id $WID -f ... ")  │   │
│  │                                                   │   │
│  │ onDidChangeConfiguration("vscode-glass.*")        │   │
│  │   └─ glassManager.apply(newConfig)                │   │
│  │                                                   │   │
│  │ deactivate()                                      │   │
│  │   └─ glassManager.cleanup()                       │   │
│  │        ├─ innerGlass.restore()                    │   │
│  │        └─ windowOpacity.restore()                 │   │
│  └──────────────────────────────────────────────────┘   │
└──────────────────────────────────────────────────────────┘
           │                        │
           ▼                        ▼
  VS Code settings.json      X11 compositor (KWin)
  workbench.colorCustom.    _NET_WM_WINDOW_OPACITY
```

---

## Architecture Decisions

### ADR-1: `child_process.exec` for xprop (not `spawn`)
**Decision**: Use `exec` (promisified) for all xprop calls.  
**Rationale**: xprop output is small and bounded; no streaming needed. `exec` with `promisify` gives cleaner async/await code. The 500ms backoff retry loop controls timing.

### ADR-2: ConfigurationTarget.Global (not Workspace)
**Decision**: Write `workbench.colorCustomizations` to User settings scope.  
**Rationale**: The glass effect should apply universally. Writing to workspace scope would only affect the current workspace folder, breaking the experience when switching projects.

### ADR-3: No persistent state file for injected keys
**Decision**: Derive injected keys from the `GLASS_TOKENS` constant — don't persist them.  
**Rationale**: The set of tokens we inject is deterministic (the same list every time). No need to write a state file. On restore, we simply remove all keys in `GLASS_TOKENS` from the existing config object.

### ADR-4: Hardcoded base color fallback
**Decision**: Use `#1e1e1e` as the fallback base color if the active theme color cannot be resolved.  
**Rationale**: The VS Code Theme Color API does not expose the resolved hex value of theme tokens programmatically. `#1e1e1e` is the default dark theme background and works well for the majority of dark theme users. A future version can add a `vscode-glass.baseColor` setting.

### ADR-5: Apply inner-glass before window-opacity in `both` mode
**Decision**: Deterministic order: inner-glass first, then window-opacity.  
**Rationale**: Inner-glass is synchronous (VS Code API write). Window-opacity involves async shell calls with retry logic. Applying inner-glass first ensures the CSS effect is visible immediately while xprop discovery runs.

---

## package.json — Key Configuration

```json
{
  "name": "vscode-glass",
  "displayName": "vscode-glass",
  "description": "Editor transparency for VS Code / VSCodium on Linux (KDE Plasma + Wayland)",
  "version": "0.1.0",
  "engines": { "vscode": "^1.60.0" },
  "activationEvents": ["onStartupFinished"],
  "main": "./out/extension.js",
  "contributes": {
    "configuration": {
      "title": "vscode-glass",
      "properties": {
        "vscode-glass.opacity": {
          "type": "number", "minimum": 0.1, "maximum": 1.0,
          "default": 0.9, "description": "Window transparency opacity (0.1–1.0)"
        },
        "vscode-glass.mode": {
          "type": "string",
          "enum": ["inner-glass", "window-opacity", "both"],
          "enumDescriptions": [
            "Apply alpha channel to VS Code color tokens only",
            "Apply X11 _NET_WM_WINDOW_OPACITY via xprop (Linux only)",
            "Apply both effects (default)"
          ],
          "default": "both"
        },
        "vscode-glass.enabled": {
          "type": "boolean", "default": true,
          "description": "Enable or disable vscode-glass transparency"
        }
      }
    }
  }
}
```

---

## Testing Strategy

### Unit Tests (`test/suite/`)
Target pure and near-pure functions — no VS Code host required:

| Test File | What is Tested |
|-----------|----------------|
| `color-utils.test.ts` | `opacityToAlphaHex`, `applyAlpha`, `mergeColorCustomizations`, `removeInjectedKeys` — boundary values (0.1, 0.5, 0.9, 1.0), edge cases |
| `config.test.ts` | `readConfig` with mocked `vscode.workspace.getConfiguration` — defaults, overrides, type coercion |
| `window-opacity.test.ts` | `opacityToXpropValue` math; `discoverWindowIds` with mocked `exec` output |
| `inner-glass.test.ts` | `apply` and `restore` with mocked `vscode.workspace.getConfiguration` — verify all 20 tokens are set, verify merge preserves pre-existing keys |

### Integration Tests (`@vscode/test-electron`)
Run in a real VS Code instance:
- Full `activate()` → `apply()` → `cleanup()` cycle
- `onDidChangeConfiguration` triggers re-apply

### E2E Tests
- Launch VS Code with the extension installed
- Verify `workbench.colorCustomizations` is written to User settings
- Verify extension deactivation removes the keys

### Test Infrastructure
- Framework: Mocha + `@vscode/test-electron`
- Runner: `test/runTest.ts` (standard VS Code extension test runner template)
- Coverage: `npx c8 npm test`
- Type check: `npx tsc --noEmit`
- Lint: `npx eslint . --ext .ts`
