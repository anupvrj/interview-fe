/**
 * Institute workspace: the institute pays, so payments and trials are refused by the server with
 * 409 { code: "MANAGED_BY_INSTITUTE", message }. Plain helpers (no React) so the API layer can use them.
 */
export const MANAGED_BY_INSTITUTE_CODE = "MANAGED_BY_INSTITUTE";
export const MANAGED_BY_INSTITUTE_TOAST_ID = "managed-by-institute";

/** One plain line for toasts and small notes. */
export function managedByInstituteMessage(institutionName?: string | null): string {
  const who = institutionName?.trim() || "your institute";
  return `Your plan is managed by ${who}. Contact your placement office if you need more.`;
}

/** True when an API error is the server's "managed by your institute" refusal. */
export function isManagedByInstituteError(err: unknown): boolean {
  const res = (err as { response?: { status?: number; data?: { code?: string } } })?.response;
  return res?.status === 409 && res.data?.code === MANAGED_BY_INSTITUTE_CODE;
}

/** The message to show for that refusal (the server's, else the standard line). */
export function managedByInstituteErrorMessage(err: unknown): string {
  const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
  return msg?.trim() || managedByInstituteMessage();
}
