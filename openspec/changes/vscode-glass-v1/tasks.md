# Tasks: vscode-glass v1 — Implementation Checklist

**Change**: vscode-glass-v1  
**Total Phases**: 9  
**Ordering**: Dependencies flow top → bottom within each phase.

---

## Phase 1: Project Scaffold

**Done condition for phase**: `npm install` succeeds, `npx tsc --noEmit` reports no errors on empty stubs, `npx eslint .` passes.

- [x] **1.1** Initialize `package.json` with all required fields:
  - `name`, `displayName`, `description`, `version: "0.1.0"`, `engines.vscode: "^1.60.0"`
  - `activationEvents: ["onStartupFinished"]`
  - `main: "./out/extension.js"`
  - `contributes.configuration` with the 3 settings (`opacity`, `mode`, `enabled`) as per spec
  - `scripts`: `compile`, `watch`, `test`, `lint`, `typecheck`
  - `devDependencies`: `@types/vscode`, `@types/mocha`, `@types/node`, `typescript`, `eslint`, `@typescript-eslint/eslint-plugin`, `@typescript-eslint/parser`, `@vscode/test-electron`, `mocha`, `c8`

- [x] **1.2** Write `tsconfig.json`:
  - `target: "ES2020"`, `module: "commonjs"`, `strict: true`, `outDir: "./out"`, `rootDir: "./src"`, `sourceMap: true`

- [x] **1.3** Write `.eslintrc.json`:
  - Use `@typescript-eslint/recommended` ruleset
  - Enable `no-console: "warn"`, `@typescript-eslint/no-explicit-any: "error"`

- [x] **1.4** Write `test/runTest.ts`:
  - Standard `@vscode/test-electron` runner template
  - Points to `test/suite/` as the test folder

- [x] **1.5** Write `test/suite/index.ts`:
  - Mocha suite runner that globs `**/*.test.js` in the suite folder

- [x] **1.6** Create empty stub files for all 6 source modules:
  - `src/extension.ts`, `src/glass-manager.ts`, `src/inner-glass.ts`
  - `src/window-opacity.ts`, `src/config.ts`, `src/color-utils.ts`
  - Each stub must export an empty placeholder so `tsc` succeeds

- [x] **1.7** Write `.vscodeignore`:
  - Exclude `src/`, `test/`, `node_modules/`, `*.map`, `.eslintrc.json`, `tsconfig.json`, `openspec/`

- [ ] **1.8** Run `npm install` and verify zero errors. Commit scaffold.

---

## Phase 2: Core Utilities

**Done condition**: All `color-utils.test.ts` and `config.test.ts` tests pass.

- [x] **2.1** Implement `src/color-utils.ts` — 4 pure functions:
  - `opacityToAlphaHex(opacity: number): string`
  - `applyAlpha(baseColor: string, opacity: number): string`
  - `mergeColorCustomizations(existing, injected): Record<string,string>`
  - `removeInjectedKeys(existing, keys): Record<string,string>`

- [x] **2.2** Write `test/suite/color-utils.test.ts`:
  - `opacityToAlphaHex(0.9)` → `"e6"`
  - `opacityToAlphaHex(0.1)` → `"1a"`
  - `opacityToAlphaHex(1.0)` → `"ff"`
  - `applyAlpha("1e1e1e", 0.9)` → `"#1e1e1ee6"`
  - `mergeColorCustomizations` preserves pre-existing keys
  - `removeInjectedKeys` removes only specified keys, leaves others intact

- [x] **2.3** Implement `src/config.ts`:
  - `GlassMode` type union
  - `GlassConfig` interface
  - `readConfig()` function reading from `vscode.workspace.getConfiguration`

- [x] **2.4** Write `test/suite/config.test.ts`:
  - Mock `vscode.workspace.getConfiguration` to return test values
  - Verify defaults: `enabled=true`, `opacity=0.9`, `mode="both"`
  - Verify override: `opacity=0.7` is read correctly

- [ ] **2.5** Run `npx tsc --noEmit` and `npm test` — all tests green.

---

## Phase 3: inner-glass Mode

**Done condition**: `inner-glass.test.ts` passes. `apply()` writes all 20 tokens to User scope.

- [x] **3.1** Define `GLASS_TOKENS` constant array (20 tokens) in `src/inner-glass.ts`

- [x] **3.2** Implement `innerGlass.apply(opacity: number): Promise<void>`:
  - Read existing `workbench.colorCustomizations`
  - Build injected map (all 20 tokens with `applyAlpha(BASE_COLOR, opacity)`)
  - Merge with existing (preserve user keys)
  - Call `config.update("colorCustomizations", merged, ConfigurationTarget.Global)`
  - Catch and surface errors via `vscode.window.showErrorMessage`

- [x] **3.3** Implement `innerGlass.restore(): Promise<void>`:
  - Read existing `workbench.colorCustomizations`
  - Call `removeInjectedKeys(existing, GLASS_TOKENS)`
  - If result is empty: `update("colorCustomizations", undefined, Global)`
  - Else: `update("colorCustomizations", cleaned, Global)`

- [x] **3.4** Write `test/suite/inner-glass.test.ts`:
  - Mock `vscode.workspace.getConfiguration` using sinon or manual stubs
  - `apply(0.9)` → `update` called with all 20 tokens ending in `"e6"`
  - `apply(0.9)` with pre-existing user keys → those keys are preserved in merged object
  - `restore()` → `update` called without GLASS_TOKENS keys
  - `restore()` with pre-existing user keys → those keys remain

- [ ] **3.5** Run `npm test` — all tests green including inner-glass suite.

---

## Phase 4: window-opacity Mode

**Done condition**: `window-opacity.test.ts` passes. `apply()` correctly calls xprop (via mocked exec). `restore()` sets `0xFFFFFFFF`.

- [x] **4.1** Implement `opacityToXpropValue(opacity: number): number`:
  - `Math.round(opacity * 0xFFFFFFFF)`

- [x] **4.2** Implement `isXpropAvailable(): Promise<boolean>`:
  - `exec("which xprop")` — resolves `true`, rejects/empty → `false`

- [x] **4.3** Implement `discoverWindowIds(): Promise<string[]>`:
  - `exec("xprop -root _NET_CLIENT_LIST")` → parse all `0x...` IDs
  - For each ID: `exec("xprop -id $WID WM_CLASS")` → filter by `"code"` or `"vscodium"`
  - Return matching WIDs

- [x] **4.4** Implement `discoverWithRetry(maxAttempts=3, delayMs=500): Promise<string[]>`:
  - Loop: call `discoverWindowIds()`; if empty and attempts remain, `await sleep(delayMs)`

- [x] **4.5** Implement `windowOpacity.apply(opacity: number): Promise<void>`:
  - Guard: `process.platform !== 'linux'` → no-op return
  - Check `isXpropAvailable()` → if false, `showWarningMessage` with apt install instructions → return
  - Call `discoverWithRetry()`
  - If no IDs found → `showInformationMessage` + return
  - For each WID: `exec(xprop set command)`
  - Catch errors, log + show info message

- [x] **4.6** Implement `windowOpacity.restore(): Promise<void>`:
  - Guard: `process.platform !== 'linux'` → no-op
  - Re-discover window IDs (no retry — best effort)
  - For each WID: `xprop -id $WID -f _NET_WM_WINDOW_OPACITY 32c -set _NET_WM_WINDOW_OPACITY 4294967295`
  - Catch silently (extension may be shutting down)

- [x] **4.7** Write `test/suite/window-opacity.test.ts`:
  - `opacityToXpropValue(0.9)` → `3865470566`
  - `opacityToXpropValue(1.0)` → `4294967295`
  - `discoverWindowIds()` with mocked exec returning sample `xprop -root` output → returns correct WIDs
  - `discoverWindowIds()` with no matching WM_CLASS → returns `[]`
  - `apply()` on non-Linux → exec never called
  - `apply()` with xprop unavailable → showWarningMessage called
  - Retry: apply() calls discoverWindowIds up to 3 times when empty
  - `restore()` → exec called with `4294967295`

- [ ] **4.8** Run `npm test` — all tests green.

---

## Phase 5: glass-manager Orchestration

**Done condition**: `glass-manager` correctly routes to both modules based on mode + platform.

- [x] **5.1** Implement `glassManager.apply(config: GlassConfig): Promise<void>`:
  - If `!config.enabled` → call `cleanup()` and return
  - Determine `applyInner` and `applyWindow` flags from mode + platform
  - Await `innerGlass.apply()` (if applicable)
  - Await `windowOpacity.apply()` (if applicable, Linux only)

- [x] **5.2** Implement `glassManager.cleanup(): Promise<void>`:
  - Await `innerGlass.restore()`
  - Await `windowOpacity.restore()` (Linux only — wrapped in platform guard)

- [x] **5.3** Manual integration test (describe steps in PR):
  - With `mode="inner-glass"`: only inner-glass.apply() called
  - With `mode="window-opacity"` on Linux: only windowOpacity.apply() called
  - With `mode="both"` on Linux: both called, inner-glass first
  - With `mode="both"` on non-Linux: only inner-glass called (no xprop)

---

## Phase 6: Extension Entry Point

**Done condition**: Extension activates in VS Code, applies glass on start, responds to settings changes, cleans up on deactivate.

- [x] **6.1** Implement `activate(context: vscode.ExtensionContext)` in `src/extension.ts`:
  - Call `config.readConfig()`
  - Await `glassManager.apply(cfg)`
  - Register `vscode.workspace.onDidChangeConfiguration(e => {...})`
    - Check `e.affectsConfiguration('vscode-glass')`
    - Re-read config; call `glassManager.apply(newCfg)`
  - Push the listener disposable to `context.subscriptions`

- [x] **6.2** Implement `deactivate()` in `src/extension.ts`:
  - Await `glassManager.cleanup()`

- [x] **6.3** Verify `activationEvents: ["onStartupFinished"]` in `package.json`.

- [ ] **6.4** Manual smoke test in VS Code:
  - Install extension (F5 Extension Development Host)
  - Verify `editor.background` in User settings has `#1e1e1e` + alpha suffix
  - Change `vscode-glass.opacity` → verify settings update live
  - Set `vscode-glass.enabled = false` → verify colors restored
  - Kill Extension Development Host → verify clean state

---

## Phase 7: Tests

**Done condition**: `npm test` passes; `npx c8 npm test` shows ≥70% coverage on `src/color-utils.ts` and `src/config.ts`.

- [ ] **7.1** Ensure all unit tests from Phases 2–4 are passing.

- [ ] **7.2** Write integration test for full `activate()` / `cleanup()` cycle using `@vscode/test-electron`:
  - Verify `workbench.colorCustomizations` is written after activation
  - Verify cleanup removes injected keys

- [ ] **7.3** Run `npx c8 npm test` and record coverage report.

- [ ] **7.4** Fix any failing tests; ensure `npx tsc --noEmit` is clean (zero errors).

- [ ] **7.5** Run `npx eslint . --ext .ts` — fix all errors (warnings acceptable).

---

## Phase 8: Documentation

**Done condition**: README and CHANGELOG present with all required content.

- [x] **8.1** Write `README.md`:
  - Description and purpose
  - Requirements (Linux, KDE Plasma / X11 compositor, `x11-utils` package)
  - Settings table: `opacity`, `mode`, `enabled` with types, defaults, descriptions
  - Mode descriptions: `inner-glass`, `window-opacity`, `both`
  - Installation instructions
  - Known limitations (xprop is Linux-only; window-opacity makes full window transparent)
  - Troubleshooting: xprop not found, window not detected

- [x] **8.2** Write `CHANGELOG.md` with initial entry `## [0.1.0] - {date}` listing all features.

- [x] **8.3** Add inline JSDoc comments to all exported functions in `src/`.

---

## Phase 9: Publishing Prep

**Done condition**: `vsce package` produces a valid `.vsix` file that installs cleanly.

- [x] **9.1** Add all required `package.json` publisher fields:
  - `publisher`, `repository.url`, `homepage`, `bugs.url`, `license`, `keywords`, `categories`

- [x] **9.2** Add `icon.png` (128×128) to the extension root. Reference it in `package.json` as `"icon": "icon.png"`.
  *(placeholder created at `docs/ICON_PLACEHOLDER.md` — actual PNG must be created manually)*

- [x] **9.3** Review and finalize `.vscodeignore`:
  - Verify `openspec/`, `test/`, `src/`, `node_modules/`, `*.map`, `.eslint*`, `tsconfig.json` are excluded
  - Only `out/`, `package.json`, `README.md`, `CHANGELOG.md`, `icon.png` are included

- [x] **9.4** Run `npm run compile` — verify `out/` is generated cleanly.

- [ ] **9.5** Install `vsce` globally: `npm install -g @vscode/vsce`

- [ ] **9.6** Run `vsce package` — verify `.vsix` is created with no warnings.

- [ ] **9.7** Install the `.vsix` locally in VS Code to verify the packaged extension works end-to-end.

---

## Dependency Graph Summary

```
Phase 1 (Scaffold)
  └─► Phase 2 (Utilities)
        ├─► Phase 3 (inner-glass)
        ├─► Phase 4 (window-opacity)
        │     └─► Phase 5 (glass-manager) ◄── Phase 3
        │               └─► Phase 6 (entry point)
        │                         └─► Phase 7 (tests)
        │                                 └─► Phase 8 (docs)
        │                                         └─► Phase 9 (publish)
        └─► Phase 4 (window-opacity)
```
