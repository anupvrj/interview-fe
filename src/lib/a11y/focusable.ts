import { version } from "react";
const SELECTOR = 'a[href],button:not([disabled]),input:not([disabled]):not([type="hidden"]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

/** Keyboard-focusable descendants of `root`, in DOM order (skips hidden/inert ones). */
export function getFocusable(root: ParentNode | null | undefined): HTMLElement[] {
  if (!root) return [];
  return Array.from(root.querySelectorAll<HTMLElement>(SELECTOR)).filter((el) => !el.closest("[inert]") && !el.closest("[aria-hidden=\"true\"]") && (el.checkVisibility?.() ?? true));
}

/**
 * Props that make a subtree `inert` (no focus, no clicks, hidden from assistive tech).
 */
export function inertProps(on: boolean): { inert?: boolean; "aria-hidden"?: "true" } {
  // React 19 (the Next.js app router) treats `inert` as a boolean and warns on "", while React 18
  // drops a boolean and needs "". Match whichever React is running.
  return on ? { inert: (REACT_19 ? true : "") as unknown as boolean, "aria-hidden": "true" } : {};
}

const REACT_19 = Number(version.split(".")[0]) >= 19;
