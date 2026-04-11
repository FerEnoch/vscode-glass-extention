import { exec } from 'child_process';
import { promisify } from 'util';
import * as vscode from 'vscode';

const execAsync = promisify(exec);

/** Maximum opacity value for `_NET_WM_WINDOW_OPACITY` property (`0xFFFFFFFF = 4294967295`). */
const MAX_XPROP_VALUE = 0xFFFFFFFF;

/**
 * Converts an opacity float (0.0–1.0) to the integer value expected by `_NET_WM_WINDOW_OPACITY`.
 *
 * The X11 property uses a 32-bit unsigned integer where `0` = fully transparent
 * and `0xFFFFFFFF` = fully opaque.
 *
 * @param opacity - Opacity value between 0.0 and 1.0
 * @returns An integer in the range [0, 4294967295]
 *
 * @example
 * opacityToXpropValue(0.9)  // 3865470566
 * opacityToXpropValue(1.0)  // 4294967295
 */
export function opacityToXpropValue(opacity: number): number {
  return Math.round(opacity * MAX_XPROP_VALUE);
}

/**
 * Checks whether the `xprop` binary is available on the system PATH.
 *
 * Uses `which xprop` to detect availability. Required for `window-opacity` mode.
 * On non-Linux systems or when `x11-utils` is not installed, this returns `false`.
 *
 * @returns `true` if `xprop` is found on PATH, `false` otherwise
 */
export async function isXpropAvailable(): Promise<boolean> {
  try {
    await execAsync('which xprop');
    return true;
  } catch {
    return false;
  }
}

/**
 * Discovers VS Code / VSCodium window IDs by querying X11 via `xprop`.
 *
 * 1. Reads `_NET_CLIENT_LIST` from the root window to get all window IDs.
 * 2. For each window, reads `WM_CLASS` and filters by `"code"` or `"vscodium"` (case-insensitive).
 *
 * @returns An array of hex window ID strings (e.g. `["0x1234", "0x5678"]`), or `[]` if none found
 */
export async function discoverWindowIds(): Promise<string[]> {
  try {
    const { stdout: clientList } = await execAsync('xprop -root _NET_CLIENT_LIST');
    // Parse all hex window IDs from output like: _NET_CLIENT_LIST(WINDOW): window id # 0x1234, 0x5678
    const idMatches = clientList.match(/0x[0-9a-fA-F]+/g);
    if (!idMatches) { return []; }

    const matching: string[] = [];
    for (const wid of idMatches) {
      try {
        const { stdout: wmClass } = await execAsync(`xprop -id ${wid} WM_CLASS`);
        // Match VS Code: WM_CLASS = "code", "Code" or VSCodium: "vscodium", "VSCodium"
        if (/"(code|vscodium)"/i.test(wmClass)) {
          matching.push(wid);
        }
      } catch {
        // Skip windows that can't be queried
      }
    }
    return matching;
  } catch {
    return [];
  }
}

/**
 * Discovers VS Code window IDs with retry logic.
 *
 * Calls {@link discoverWindowIds} up to `maxAttempts` times, sleeping `delayMs`
 * between attempts. Returns as soon as at least one window ID is found.
 * Useful on startup when VS Code windows may not be registered yet.
 *
 * @param maxAttempts - Maximum number of discovery attempts (default: 3)
 * @param delayMs - Milliseconds to wait between retries (default: 500)
 * @returns An array of hex window ID strings, or `[]` if all attempts fail
 */
export async function discoverWithRetry(
  maxAttempts = 3,
  delayMs = 500
): Promise<string[]> {
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const ids = await discoverWindowIds();
    if (ids.length > 0) { return ids; }
    if (attempt < maxAttempts - 1) {
      await new Promise<void>(resolve => setTimeout(resolve, delayMs));
    }
  }
  return [];
}

/**
 * Applies window-level opacity via `xprop` on Linux.
 *
 * Guards:
 * - No-op on non-Linux platforms (silent return)
 * - Shows a warning if `xprop` is not installed
 * - Shows an info message if no VS Code windows are found
 *
 * For each discovered window, sets `_NET_WM_WINDOW_OPACITY` to the computed value.
 *
 * @param opacity - Opacity value between 0.1 and 1.0
 */
export async function apply(opacity: number): Promise<void> {
  if (process.platform !== 'linux') {
    return; // silent no-op on non-Linux
  }

  const available = await isXpropAvailable();
  if (!available) {
    vscode.window.showWarningMessage(
      'vscode-glass: xprop not found. Install it with: sudo apt install x11-utils'
    );
    return;
  }

  const windowIds = await discoverWithRetry();
  if (windowIds.length === 0) {
    vscode.window.showInformationMessage(
      'vscode-glass: Could not find VS Code window via xprop. window-opacity mode skipped.'
    );
    return;
  }

  const xpropValue = opacityToXpropValue(opacity);
  for (const wid of windowIds) {
    try {
      await execAsync(
        `xprop -id ${wid} -f _NET_WM_WINDOW_OPACITY 32c -set _NET_WM_WINDOW_OPACITY ${xpropValue}`
      );
    } catch (err) {
      vscode.window.showInformationMessage(
        `vscode-glass: Failed to set opacity for window ${wid}: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  }
}

/**
 * Restores all discovered VS Code windows to fully opaque (`0xFFFFFFFF`).
 *
 * Best-effort operation — uses a single discovery attempt (no retry) and
 * silently ignores all errors, since this is typically called during extension
 * shutdown when the window may already be closing.
 *
 * No-op on non-Linux platforms.
 */
export async function restore(): Promise<void> {
  if (process.platform !== 'linux') {
    return; // no-op
  }
  // Best-effort restore — no retry, catch silently
  try {
    const windowIds = await discoverWindowIds();
    for (const wid of windowIds) {
      try {
        await execAsync(
          `xprop -id ${wid} -f _NET_WM_WINDOW_OPACITY 32c -set _NET_WM_WINDOW_OPACITY ${MAX_XPROP_VALUE}`
        );
      } catch {
        // Ignore — extension may be shutting down
      }
    }
  } catch {
    // Ignore all errors during restore
  }
}
