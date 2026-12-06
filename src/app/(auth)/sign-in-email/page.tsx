"use client";

import { Suspense, useEffect, useId, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useSignIn, useUser } from "@clerk/nextjs";
import { CircleAlert, Loader2, Mail } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AuthCardLayout } from "@/components/app/AuthCardLayout";
import { passwordChecks } from "@/lib/b2b/password";
import { cn } from "@/lib/utils";

type Mode = "password" | "code" | "reset";

function clerkMessage(e: unknown, fallback: string): string {
  const err = (e as { errors?: { longMessage?: string; message?: string; code?: string }[] }).errors?.[0];
  if (err?.code === "form_password_incorrect") return "That password isn't right. Try again, use an email code, or reset it.";
  if (err?.code === "form_code_incorrect") return "That code isn't right. Check the email and try again.";
  if (err?.code === "form_identifier_not_found") return "We couldn't find an account with that email.";
  return err?.longMessage || err?.message || (e as Error)?.message || fallback;
}

/** Only same-site paths are followed after sign-in. */
function safeNext(raw: string | null): string {
  return raw && raw.startsWith("/") && !raw.startsWith("//") ? raw : "/dashboard";
}

/**
 * Email sign-in (Figma "Invite flow" screens 6–7): email, then a password or a one-time email code;
 * "Forgot password?" resets it with an email code. No Google — this is the page institute members
 * (and anyone who prefers email) use.
 */
function EmailSignIn() {
  const search = useSearchParams();
  const next = safeNext(search.get("redirect_url"));
  const { isLoaded: userLoaded, isSignedIn } = useUser();
  const { signIn, setActive, isLoaded } = useSignIn();
  const [email, setEmail] = useState(search.get("email") ?? "");
  const [mode, setMode] = useState<Mode>(search.get("mode") === "reset" ? "reset" : search.get("mode") === "code" ? "code" : "password");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [codeSent, setCodeSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const ids = { email: useId(), pw: useId(), code: useId(), npw: useId() };

  useEffect(() => {
    if (userLoaded && isSignedIn) window.location.assign(next);
  }, [userLoaded, isSignedIn, next]);

  const switchMode = (m: Mode) => {
    setMode(m);
    setCode("");
    setCodeSent(false);
    setError(null);
  };

  const done = async (sessionId: string | null | undefined, status: string | null) => {
    if (status !== "complete" || !sessionId) throw new Error("This account needs another sign-in step. Use the main sign-in page.");
    await setActive?.({ session: sessionId });
    // Full load: the dashboard (and the password-change check) start fresh with the new session.
    window.location.assign(next);
  };

  const sendCode = async () => {
    if (!signIn) return;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return setError("Enter your email address.");
    setBusy(true);
    setError(null);
    try {
      if (mode === "reset") {
        await signIn.create({ strategy: "reset_password_email_code", identifier: email.trim() });
      } else {
        const started = await signIn.create({ identifier: email.trim() });
        const factor = started.supportedFirstFactors?.find((f) => f.strategy === "email_code") as { emailAddressId?: string } | undefined;
        if (!factor?.emailAddressId) throw new Error("Email codes aren't available for this account. Use your password.");
        await signIn.prepareFirstFactor({ strategy: "email_code", emailAddressId: factor.emailAddressId });
      }
      setCodeSent(true);
    } catch (e) {
      setError(clerkMessage(e, "We couldn't send a code. Try again."));
    } finally {
      setBusy(false);
    }
  };

  const submit = async () => {
    if (!signIn) return;
    if (mode !== "password" && !codeSent) return void sendCode();
    setBusy(true);
    setError(null);
    try {
      if (mode === "password") {
        const r = await signIn.create({ identifier: email.trim(), password });
        await done(r.createdSessionId, r.status);
      } else if (mode === "code") {
        const r = await signIn.attemptFirstFactor({ strategy: "email_code", code: code.trim() });
        await done(r.createdSessionId, r.status);
      } else {
        if (!passwordChecks(newPassword).every((c) => c.ok)) throw new Error("Use at least 10 characters with letters and numbers.");
        const r = await signIn.attemptFirstFactor({ strategy: "reset_password_email_code", code: code.trim(), password: newPassword });
        await done(r.createdSessionId, r.status);
      }
    } catch (e) {
      setError(clerkMessage(e, "We couldn't sign you in. Try again."));
    } finally {
      setBusy(false);
    }
  };

  const title = mode === "reset" ? "Reset your password" : "Sign in";
  const subtitle = mode === "reset" ? "We'll email you a code. Enter it with your new password." : "Use your email. Pick a password or a one-time code.";
  const label = mode !== "password" && !codeSent ? "Send code" : mode === "reset" ? "Reset and sign in" : "Sign in";
  const input = "h-11 w-full rounded-xl border border-input bg-background px-3.5 text-[16px] text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-ring/60 sm:text-[14px]";

  return (
    <AuthCardLayout documentTitle={title} title={title} subtitle={subtitle} footer={<span>Prefer Google? <Link href={`/sign-in?redirect_url=${encodeURIComponent(next)}`} className="font-medium text-primary hover:underline">Use the main sign-in</Link></span>}>
      <form noValidate onSubmit={(e) => { e.preventDefault(); void submit(); }} className="space-y-4">
        <div className="space-y-1.5">
          <label htmlFor={ids.email} className="block text-[13.5px] font-medium text-foreground">Email</label>
          <input id={ids.email} type="email" autoComplete="email" value={email} onChange={(e) => { setEmail(e.target.value); setCodeSent(false); }} className={input} required />
        </div>

        {mode !== "reset" ? (
          <div role="tablist" aria-label="How to sign in" className="grid grid-cols-2 gap-1 rounded-xl border border-border bg-background p-1">
            {(["password", "code"] as const).map((m) => (
              <button key={m} type="button" role="tab" aria-selected={mode === m} onClick={() => switchMode(m)} className={cn("h-9 rounded-lg text-[13.5px] font-medium transition-colors", mode === m ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground")}>
                {m === "password" ? "Password" : "Email me a code"}
              </button>
            ))}
          </div>
        ) : null}

        {mode === "password" ? (
          <>
            <div className="space-y-1.5">
              <label htmlFor={ids.pw} className="block text-[13.5px] font-medium text-foreground">Password</label>
              <input id={ids.pw} type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} className={input} required />
            </div>
            <div className="flex justify-end">
              <button type="button" onClick={() => switchMode("reset")} className="text-[13px] font-medium text-primary hover:underline">Forgot password?</button>
            </div>
          </>
        ) : codeSent ? (
          <>
            <p className="flex items-center gap-2 rounded-xl bg-emerald-500/12 px-3 py-2.5 text-[13px] text-foreground">
              <Mail className="size-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden />We sent a 6-digit code to {email.trim()}
            </p>
            <div className="space-y-1.5">
              <label htmlFor={ids.code} className="block text-[13.5px] font-medium text-foreground">6-digit code</label>
              <input id={ids.code} inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} className={cn(input, "font-mono tracking-[0.4em]")} required />
            </div>
            {mode === "reset" ? (
              <div className="space-y-1.5">
                <label htmlFor={ids.npw} className="block text-[13.5px] font-medium text-foreground">New password</label>
                <input id={ids.npw} type="password" autoComplete="new-password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} className={input} aria-describedby={`${ids.npw}-hint`} required />
                <p id={`${ids.npw}-hint`} className="text-[12.5px] text-muted-foreground">At least 10 characters, with letters and numbers.</p>
              </div>
            ) : null}
            <button type="button" onClick={() => void sendCode()} disabled={busy} className="text-[13px] font-medium text-primary hover:underline">Send a new code</button>
          </>
        ) : null}

        {error ? (
          <div role="alert" className="flex gap-2 rounded-xl border border-red-300/60 bg-red-50/60 p-3 text-[13px] text-foreground dark:border-red-500/30 dark:bg-red-500/5">
            <CircleAlert className="mt-0.5 size-4 shrink-0 text-red-600" aria-hidden />
            <p>{error}</p>
          </div>
        ) : null}

        <Button type="submit" className="h-11 w-full rounded-xl" disabled={busy || !isLoaded}>
          {busy ? <Loader2 className="mr-2 size-4 animate-spin" aria-hidden /> : null} {label}
        </Button>
        {mode === "reset" ? (
          <button type="button" onClick={() => switchMode("password")} className="w-full text-center text-[13px] font-medium text-primary hover:underline">Back to sign in</button>
        ) : null}
      </form>
    </AuthCardLayout>
  );
}

export default function EmailSignInPage() {
  return (
    <Suspense fallback={null}>
      <EmailSignIn />
    </Suspense>
  );
}
