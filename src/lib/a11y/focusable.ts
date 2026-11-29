const SELECTOR = 'a[href],button:not([disabled]),input:not([disabled]):not([type="hidden"]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

/** Keyboard-focusable descendants of `root`, in DOM order (skips hidden/inert ones). */
export function getFocusable(root: ParentNode | null | undefined): HTMLElement[] {
  if (!root) return [];
  return Array.from(root.querySelectorAll<HTMLElement>(SELECTOR)).filter((el) => !el.closest("[inert]") && !el.closest("[aria-hidden=\"true\"]") && (el.checkVisibility?.() ?? true));
}

/**
 * Props that make a subtree `inert` (no focus, no clicks, hidden from assistive tech). React 18
 * drops a boolean `inert`, so the attribute is set as an empty string.
 */
export function inertProps(on: boolean): Record<string, string> {
  return on ? { inert: "", "aria-hidden": "true" } : {};
}
