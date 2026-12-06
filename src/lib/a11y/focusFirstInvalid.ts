/**
 * Moves focus to the first invalid control inside `root` (WCAG 3.3.1 / 2.4.3). A container marked
 * invalid (e.g. a radiogroup) hands focus to its first enabled control. Returns what got focus.
 */
export function focusFirstInvalid(root: ParentNode | null | undefined): HTMLElement | null {
  if (!root) return null;
  const invalid = root.querySelector<HTMLElement>('[aria-invalid="true"]');
  if (!invalid) return null;
  const focusable = "input:not([disabled]),select:not([disabled]),textarea:not([disabled]),button:not([disabled]),[tabindex]:not([tabindex='-1'])";
  const target = invalid.matches(focusable) ? invalid : invalid.querySelector<HTMLElement>(focusable) ?? invalid;
  if (target === invalid && !target.matches(focusable) && !target.hasAttribute("tabindex")) target.setAttribute("tabindex", "-1");
  target.focus();
  target.scrollIntoView?.({ block: "center" });
  return target;
}
