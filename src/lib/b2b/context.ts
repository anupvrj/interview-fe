/**
 * Remembered workspace context ("personal" or "institute") in a first-party cookie.
 * It's only a preference: the server re-checks it against the membership on every request
 * (header x-ix-context). No secrets in it. docs/b2b/ARCHITECTURE.md §3.
 */
export type IxContext = "personal" | "institute";
export const CONTEXT_COOKIE = "ix_ctx";
const MAX_AGE = 60 * 60 * 24 * 180; // 180 days

/** Which account the remembered choice belongs to (a browser can be shared between accounts). */
export const CONTEXT_OWNER_COOKIE = "ix_ctx_u";

/** The signed-in Clerk user id, when Clerk has loaded in this browser. */
function currentUserId(): string | null {
  if (typeof window === "undefined") return null;
  const clerk = (window as unknown as { Clerk?: { user?: { id?: string } | null } }).Clerk;
  return clerk?.user?.id ?? null;
}

function cookieValue(name: string): string | null {
  if (typeof document === "undefined") return null;
  const m = document.cookie.match(new RegExp(`(?:^|;\\s*)${name}=([^;]*)`));
  return m ? decodeURIComponent(m[1]) : null;
}

/**
 * The remembered choice, only if it was made by the account signed in now. A choice left by
 * another account (or from before choices were tied to an account) is ignored, so a new student
 * never starts in someone else's workspace.
 */
export function readContextCookie(): IxContext | null {
  const value = cookieValue(CONTEXT_COOKIE);
  if (value !== "personal" && value !== "institute") return null;
  const owner = cookieValue(CONTEXT_OWNER_COOKIE);
  const uid = currentUserId();
  if (!owner) return null;
  if (uid && owner !== uid) return null;
  return value;
}

export function writeContextCookie(ctx: IxContext): void {
  if (typeof document === "undefined") return;
  const secure = typeof location !== "undefined" && location.protocol === "https:" ? "; Secure" : "";
  const attrs = `; Path=/; Max-Age=${MAX_AGE}; SameSite=Lax${secure}`;
  document.cookie = `${CONTEXT_COOKIE}=${ctx}${attrs}`;
  const uid = currentUserId();
  if (uid) document.cookie = `${CONTEXT_OWNER_COOKIE}=${encodeURIComponent(uid)}${attrs}`;
}

export function clearContextCookie(): void {
  if (typeof document === "undefined") return;
  document.cookie = `${CONTEXT_COOKIE}=; Path=/; Max-Age=0; SameSite=Lax`;
  document.cookie = `${CONTEXT_OWNER_COOKIE}=; Path=/; Max-Age=0; SameSite=Lax`;
}
