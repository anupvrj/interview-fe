/**
 * Remembered workspace context ("personal" or "institute") in a first-party cookie.
 * It's only a preference: the server re-checks it against the membership on every request
 * (header x-ix-context). No secrets in it. docs/b2b/ARCHITECTURE.md §3.
 */
export type IxContext = "personal" | "institute";
export const CONTEXT_COOKIE = "ix_ctx";
const MAX_AGE = 60 * 60 * 24 * 180; // 180 days

export function readContextCookie(): IxContext | null {
  if (typeof document === "undefined") return null;
  const m = document.cookie.match(/(?:^|;\s*)ix_ctx=(personal|institute)(?:;|$)/);
  return (m?.[1] as IxContext) ?? null;
}

export function writeContextCookie(ctx: IxContext): void {
  if (typeof document === "undefined") return;
  const secure = typeof location !== "undefined" && location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${CONTEXT_COOKIE}=${ctx}; Path=/; Max-Age=${MAX_AGE}; SameSite=Lax${secure}`;
}

export function clearContextCookie(): void {
  if (typeof document === "undefined") return;
  document.cookie = `${CONTEXT_COOKIE}=; Path=/; Max-Age=0; SameSite=Lax`;
}
