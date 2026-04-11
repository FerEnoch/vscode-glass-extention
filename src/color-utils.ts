/**
 * Converts an opacity float (0.0–1.0) to a 2-character hexadecimal alpha string.
 *
 * The value is clamped to [0, 1] before conversion, so out-of-range inputs
 * are safe. The result is zero-padded to always be exactly 2 characters.
 *
 * @param opacity - Opacity value between 0.0 (fully transparent) and 1.0 (fully opaque)
 * @returns A 2-char lowercase hex string representing the alpha channel (e.g. `"e6"` for 0.9)
 *
 * @example
 * opacityToAlphaHex(0.9)  // "e6"
 * opacityToAlphaHex(1.0)  // "ff"
 * opacityToAlphaHex(0.1)  // "1a"
 */
export function opacityToAlphaHex(opacity: number): string {
  const clamped = Math.max(0, Math.min(1, opacity));
  return Math.round(clamped * 255).toString(16).padStart(2, '0');
}

/**
 * Applies an alpha channel to a 6-character hex base color, producing a `#RRGGBBAA` string.
 *
 * The `baseColor` may optionally include a leading `#` — it will be stripped before use.
 *
 * @param baseColor - A 6-char hex color string, with or without `#` prefix (e.g. `"1e1e1e"` or `"#1e1e1e"`)
 * @param opacity - Opacity value between 0.0 (fully transparent) and 1.0 (fully opaque)
 * @returns A full `#RRGGBBAA` color string (e.g. `"#1e1e1ee6"`)
 */
export function applyAlpha(baseColor: string, opacity: number): string {
  const cleanBase = baseColor.replace('#', '');
  return `#${cleanBase}${opacityToAlphaHex(opacity)}`;
}

/**
 * Merges injected color customization keys into an existing `workbench.colorCustomizations` object.
 *
 * Injected keys override existing ones with the same name (spread order: existing first, injected second).
 * Pre-existing user keys that are NOT in `injected` are preserved unchanged.
 *
 * @param existing - The current `workbench.colorCustomizations` object from VS Code settings
 * @param injected - The glass token map to inject (e.g. `{ "editor.background": "#1e1e1ee6" }`)
 * @returns A new merged object containing all existing keys plus all injected keys
 */
export function mergeColorCustomizations(
  existing: Record<string, string>,
  injected: Record<string, string>
): Record<string, string> {
  return { ...existing, ...injected };
}

/**
 * Removes only the specified keys from an existing `workbench.colorCustomizations` object.
 *
 * All keys NOT listed in `keys` are left intact. Returns a new object — does not mutate the input.
 *
 * @param existing - The current `workbench.colorCustomizations` object from VS Code settings
 * @param keys - Array of token keys to remove (e.g. `GLASS_TOKENS`)
 * @returns A new object with the specified keys removed; all other keys preserved
 */
export function removeInjectedKeys(
  existing: Record<string, string>,
  keys: string[]
): Record<string, string> {
  const result = { ...existing };
  for (const key of keys) {
    delete result[key];
  }
  return result;
}
