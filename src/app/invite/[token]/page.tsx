"use client";

import { useCallback, useEffect, useId, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useClerk, useSignIn, useUser } from "@clerk/nextjs";
import { AlertTriangle, Building2, Check, CircleAlert, Clock, Loader2, Lock, Mail, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AuthCardLayout } from "@/components/app/AuthCardLayout";
import { membersApi, type InvitePreview, B2BApiError } from "@/lib/b2b/api";
import { writeContextCookie } from "@/lib/b2b/context";
import { passwordChecks } from "@/lib/b2b/password";
import { cn } from "@/lib/utils";

type Valid = Exclude<InvitePreview, { status: "invalid" }>;

const PROBLEM: Record<string, { title: string; body: string; icon: typeof Clock; tone: string }> = {
  invalid: { title: "This link isn't valid", body: "Open the whole link from the email, or ask your placement office for a new one.", icon: AlertTriangle, tone: "text-red-600 bg-red-500/12 dark:text-red-400" },
  expired: { title: "This invitation has expired", body: "Invitations last 7 days. Ask your placement office to send a new one.", icon: Clock, tone: "text-amber-600 bg-amber-500/14 dark:text-amber-400" },
  revoked: { title: "This invitation was cancelled", body: "Ask your placement office if you should have access.", icon: AlertTriangle, tone: "text-amber-600 bg-amber-500/14 dark:text-amber-400" },
  used: { title: "Already accepted", body: "This invitation was used. Sign in to continue.", icon: Check, tone: "text-primary bg-primary/12" },
};

function clerkMessage(e: unknown, fallback: string): string {
  const err = (e as { errors?: { longMessage?: string; message?: string; code?: string }[] }).errors?.[0];
  if (err?.code === "form_password_incorrect") return "That password isn't right. Try again or use an email code.";
  if (err?.code === "form_code_incorrect") return "That code isn't right. Check the email and try again.";
  return err?.longMessage || err?.message || (e as Error)?.message || fallback;
}

/**
 * Accept an institute invitation in one place (docs: Figma "Invite flow"):
 * - new email: name + password → account created, joined and signed in;
 * - email that has an account: password or an email code → joined;
 * - already signed in with that email: one button.
 * No separate sign-up page, no Google, no extra verification step.
 */
export default function InvitePage() {
  const { token } = useParams() as { token: string };
  const { isLoaded, isSignedIn, user } = useUser();
  const { signIn, setActive, isLoaded: signInLoaded } = useSignIn();
  const { signOut } = useClerk();
  const [preview, setPreview] = useState<InvitePreview | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [done, setDone] = useState<{ name: string; href: string } | null>(null);

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      setPreview(await membersApi.previewInvite(token));
    } catch (e) {
      setLoadError((e as Error).message);
    }
  }, [token]);
  useEffect(() => {
    void load();
  }, [load]);

  /** After the person is signed in: join (if not done by register), then go to the workspace. */
  const finish = async (res: { institutionId: string; role: string }, displayName: string) => {
    writeContextCookie("institute");
    const href = res.role !== "student" ? `/dashboard/institute/${res.institutionId}` : "/dashboard";
    setDone({ name: displayName, href });
    window.setTimeout(() => window.location.assign(href), 1400);
  };

  if (loadError) {
    return (
      <AuthCardLayout documentTitle="Accept invitation" title="We couldn't open this invitation" subtitle={loadError}>
        <Button className="h-11 w-full rounded-xl" onClick={() => void load()}>Try again</Button>
      </AuthCardLayout>
    );
  }
  if (!preview || !isLoaded || !signInLoaded) {
    return (
      <AuthCardLayout documentTitle="Accept invitation" title="Opening your invitation…">
        <div className="flex justify-center py-6"><Loader2 className="size-6 animate-spin text-primary" aria-label="Loading" /></div>
      </AuthCardLayout>
    );
  }

  if (done) return <Done name={done.name} institution={preview.status === "valid" ? preview.institutionName : ""} href={done.href} />;

  if (preview.status !== "valid") {
    const p = PROBLEM[preview.status];
    return (
      <AuthCardLayout documentTitle="Accept invitation">
        <div className="flex flex-col items-center gap-3 text-center">
          <span className={cn("grid size-14 place-items-center rounded-full", p.tone)} aria-hidden><p.icon className="size-6" /></span>
          <h1 className="text-[22px] font-bold tracking-tight text-foreground">{p.title}</h1>
          <p className="text-[14px] text-muted-foreground">{p.body}</p>
          <Button asChild variant="outline" className="mt-2 h-11 w-full rounded-xl"><Link href="/sign-in-email">Go to sign in</Link></Button>
        </div>
      </AuthCardLayout>
    );
  }

  if (preview.institutePaused) {
    return <AuthCardLayout documentTitle="Accept invitation" title={`${preview.institutionName}'s access is paused`} subtitle="Please try again later, or contact your placement office."><span /></AuthCardLayout>;
  }

  const signedInEmails = (user?.emailAddresses ?? []).map((e) => e.emailAddress.toLowerCase());
  const signedInAsInvited = isSignedIn && signedInEmails.includes(preview.email.toLowerCase());

  return (
    <AuthCardLayout documentTitle={`Join ${preview.institutionName}`}>
      <Header preview={preview} subtitle={isSignedIn && !signedInAsInvited ? "You're signed in with a different account." : preview.hasAccount || signedInAsInvited ? "This email already has an InterviewTrix account. Confirm it's you to join." : `You've been invited as ${preview.roleLabel.toLowerCase()}. Set a password and you're in.`} />
      {isSignedIn && !signedInAsInvited ? (
        <WrongAccount email={user?.primaryEmailAddress?.emailAddress ?? ""} invited={preview.email} onSwitch={() => void signOut({ redirectUrl: `/invite/${encodeURIComponent(token)}` })} />
      ) : signedInAsInvited ? (
        <AcceptSignedIn token={token} preview={preview} onDone={(r) => void finish(r, user?.firstName || preview.email.split("@")[0])} />
      ) : preview.hasAccount ? (
        <ExistingAccount
          token={token}
          preview={preview}
          signIn={signIn}
          activate={(sessionId) => setActive({ session: sessionId })}
          onDone={(r, name) => void finish(r, name)}
        />
      ) : (
        <NewAccount
          token={token}
          preview={preview}
          signIn={signIn}
          activate={(sessionId) => setActive({ session: sessionId })}
          onHasAccount={() => setPreview({ ...preview, hasAccount: true })}
          onDone={(r, name) => void finish(r, name)}
        />
      )}
    </AuthCardLayout>
  );
}

function Header({ preview, subtitle }: { preview: Valid; subtitle: string }) {
  return (
    <div className="mb-6 flex flex-col items-center gap-2.5 text-center">
      <span className="grid size-12 place-items-center rounded-2xl bg-primary/12 text-primary" aria-hidden><Building2 className="size-6" /></span>
      <h1 className="text-[22px] font-bold tracking-tight text-foreground">Join {preview.institutionName}</h1>
      <p className="max-w-[340px] text-[13.5px] text-muted-foreground">{subtitle}</p>
    </div>
  );
}

function EmailChip({ email }: { email: string }) {
  return (
    <div className="flex h-11 items-center gap-2.5 rounded-xl border border-border bg-background px-3.5 text-[14px] text-foreground">
      <Mail className="size-4 shrink-0 text-muted-foreground" aria-hidden />
      <span className="min-w-0 flex-1 truncate" aria-label="Invited email">{email}</span>
      <Lock className="size-3.5 shrink-0 text-muted-foreground" aria-label="This email can't be changed" />
    </div>
  );
}

function Field({ label, error, hint, ...input }: { label: string; error?: string; hint?: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  const id = useId();
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-[13.5px] font-medium text-foreground">{label}</label>
      <input
        id={id}
        {...input}
        aria-invalid={!!error}
        aria-describedby={error || hint ? `${id}-msg` : undefined}
        className="h-11 w-full rounded-xl border border-input bg-background px-3.5 text-[16px] text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-ring/60 aria-[invalid=true]:border-destructive sm:text-[14px]"
      />
      {error ? <p id={`${id}-msg`} className="text-[12.5px] text-destructive">{error}</p> : hint ? <p id={`${id}-msg`} className="text-[12.5px] text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

function Alert({ children }: { children: React.ReactNode }) {
  return (
    <div role="alert" className="flex gap-2 rounded-xl border border-red-300/60 bg-red-50/60 p-3 text-[13px] text-foreground dark:border-red-500/30 dark:bg-red-500/5">
      <CircleAlert className="mt-0.5 size-4 shrink-0 text-red-600" aria-hidden />
      <div>{children}</div>
    </div>
  );
}

type SignInRes = NonNullable<ReturnType<typeof useSignIn>["signIn"]>;
type JoinRes = { institutionId: string; role: string };

function NewAccount({ token, preview, signIn, activate, onHasAccount, onDone }: { token: string; preview: Valid; signIn: SignInRes | undefined; activate: (sessionId: string) => Promise<unknown>; onHasAccount: () => void; onDone: (r: JoinRes, name: string) => void }) {
  const [name, setName] = useState(preview.name ?? "");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const checks = passwordChecks(password);

  const submit = async () => {
    const e: Record<string, string> = {};
    if (!name.trim()) e.name = "Enter your name";
    if (!checks.every((c) => c.ok)) e.password = "Use at least 10 characters with letters and numbers";
    setErrors(e);
    if (Object.keys(e).length || !signIn) return;
    setBusy(true);
    try {
      const res = await membersApi.registerInvite(token, { name: name.trim(), password });
      // One-time ticket from the server: signed in without another screen.
      const attempt = await signIn.create({ strategy: "ticket", ticket: res.ticket });
      if (attempt.status !== "complete" || !attempt.createdSessionId) throw new Error("Your account is ready. Sign in with your email and new password.");
      await activate(attempt.createdSessionId);
      onDone(res, name.trim().split(" ")[0]);
    } catch (err) {
      const b = err instanceof B2BApiError ? err : null;
      if (b?.code === "HAS_ACCOUNT") return onHasAccount();
      if (b?.field === "name" || b?.field === "password") setErrors({ [b.field]: b.message });
      else setErrors({ form: b?.message || clerkMessage(err, "Something went wrong. Try again.") });
    } finally {
      setBusy(false);
    }
  };

  return (
    <form noValidate onSubmit={(e) => { e.preventDefault(); void submit(); }} className="space-y-4">
      <EmailChip email={preview.email} />
      <Field label="Your name" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} error={errors.name} required />
      <div className="space-y-2">
        <Field label="Create a password" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} error={errors.password} required />
        <ul className="space-y-1" aria-label="Password rules">
          {checks.map((c) => (
            <li key={c.label} className={cn("flex items-center gap-2 text-[12.5px]", c.ok ? "text-foreground" : "text-muted-foreground")}>
              <span className={cn("grid size-4 place-items-center rounded-full", c.ok ? "bg-emerald-500/20 text-emerald-600 dark:text-emerald-400" : "bg-muted text-muted-foreground")} aria-hidden><Check className="size-2.5" /></span>
              {c.label}<span className="sr-only">{c.ok ? " — done" : " — not yet"}</span>
            </li>
          ))}
        </ul>
      </div>
      {errors.form ? <Alert>{errors.form}</Alert> : null}
      <Button type="submit" className="h-11 w-full rounded-xl" disabled={busy}>
        {busy ? <Loader2 className="mr-2 size-4 animate-spin" aria-hidden /> : null} Accept & join
      </Button>
      <p className="text-center text-[12px] text-muted-foreground">{preview.institutionName} will see only what you do in its workspace.</p>
    </form>
  );
}

function ExistingAccount({ token, preview, signIn, activate, onDone }: { token: string; preview: Valid; signIn: SignInRes | undefined; activate: (sessionId: string) => Promise<unknown>; onDone: (r: JoinRes, name: string) => void }) {
  const [mode, setMode] = useState<"password" | "code">("password");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [codeSent, setCodeSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const join = async (sessionId: string) => {
    await activate(sessionId);
    const res = await membersApi.acceptInvite(token);
    onDone(res, preview.email.split("@")[0]);
  };

  const sendCode = async () => {
    if (!signIn) return;
    setBusy(true);
    setError(null);
    try {
      const started = await signIn.create({ identifier: preview.email });
      const factor = started.supportedFirstFactors?.find((f) => f.strategy === "email_code") as { emailAddressId?: string } | undefined;
      if (!factor?.emailAddressId) throw new Error("Email codes aren't available for this account. Use your password.");
      await signIn.prepareFirstFactor({ strategy: "email_code", emailAddressId: factor.emailAddressId });
      setCodeSent(true);
    } catch (e) {
      setError(clerkMessage(e, "We couldn't send a code. Try again."));
    } finally {
      setBusy(false);
    }
  };

  const submit = async () => {
    if (!signIn) return;
    setBusy(true);
    setError(null);
    try {
      const attempt =
        mode === "password"
          ? await signIn.create({ identifier: preview.email, password })
          : await signIn.attemptFirstFactor({ strategy: "email_code", code: code.trim() });
      if (attempt.status !== "complete" || !attempt.createdSessionId) throw new Error("This account needs another sign-in step. Sign in from the sign-in page, then open the invite link again.");
      await join(attempt.createdSessionId);
    } catch (e) {
      const b = e instanceof B2BApiError ? e : null;
      setError(b?.message || clerkMessage(e, "We couldn't sign you in. Try again."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form noValidate onSubmit={(e) => { e.preventDefault(); if (mode === "code" && !codeSent) void sendCode(); else void submit(); }} className="space-y-4">
      <EmailChip email={preview.email} />
      <div role="tablist" aria-label="How to confirm it's you" className="grid grid-cols-2 gap-1 rounded-xl border border-border bg-background p-1">
        {(["password", "code"] as const).map((m) => (
          <button key={m} type="button" role="tab" aria-selected={mode === m} onClick={() => { setMode(m); setError(null); }} className={cn("h-9 rounded-lg text-[13.5px] font-medium transition-colors", mode === m ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground")}>
            {m === "password" ? "Password" : "Email me a code"}
          </button>
        ))}
      </div>
      {mode === "password" ? (
        <>
          <Field label="Password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
          <div className="flex justify-end">
            <Link href={`/sign-in-email?mode=reset&email=${encodeURIComponent(preview.email)}&redirect_url=${encodeURIComponent(`/invite/${token}`)}`} className="text-[13px] font-medium text-primary hover:underline">Forgot password?</Link>
          </div>
        </>
      ) : codeSent ? (
        <>
          <p className="flex items-center gap-2 rounded-xl bg-emerald-500/12 px-3 py-2.5 text-[13px] text-foreground"><Mail className="size-4 text-emerald-600 dark:text-emerald-400" aria-hidden />We sent a 6-digit code to {preview.email}</p>
          <Field label="6-digit code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} required />
          <button type="button" className="text-[13px] font-medium text-primary hover:underline" onClick={() => void sendCode()} disabled={busy}>Send a new code</button>
        </>
      ) : (
        <p className="text-[13px] text-muted-foreground">We'll email a one-time code to {preview.email}.</p>
      )}
      {error ? <Alert>{error}</Alert> : null}
      <Button type="submit" className="h-11 w-full rounded-xl" disabled={busy || (mode === "password" ? !password : codeSent && code.length < 6)}>
        {busy ? <Loader2 className="mr-2 size-4 animate-spin" aria-hidden /> : null}
        {mode === "code" && !codeSent ? "Send code" : "Accept & join"}
      </Button>
      <p className="flex items-start gap-2 rounded-xl bg-primary/[0.07] px-3 py-2.5 text-[12.5px] text-foreground">
        <ShieldCheck className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
        Your personal practice stays private. Switch between Personal and {preview.institutionName} from the top bar.
      </p>
    </form>
  );
}

function AcceptSignedIn({ token, preview, onDone }: { token: string; preview: Valid; onDone: (r: JoinRes) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="space-y-4">
      <EmailChip email={preview.email} />
      {error ? <Alert>{error}</Alert> : null}
      <Button
        className="h-11 w-full rounded-xl"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setError(null);
          try {
            onDone(await membersApi.acceptInvite(token));
          } catch (e) {
            setError((e as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy ? <Loader2 className="mr-2 size-4 animate-spin" aria-hidden /> : null} Accept & join
      </Button>
    </div>
  );
}

function WrongAccount({ email, invited, onSwitch }: { email: string; invited: string; onSwitch: () => void }) {
  return (
    <div className="space-y-4 text-center">
      <p className="text-[13.5px] text-muted-foreground">
        You're signed in as <span className="font-medium text-foreground">{email}</span>. This invitation is for <span className="font-medium text-foreground">{invited}</span>.
      </p>
      <Button className="h-11 w-full rounded-xl" onClick={onSwitch}>Sign out and continue</Button>
    </div>
  );
}

function Done({ name, institution, href }: { name: string; institution: string; href: string }) {
  return (
    <AuthCardLayout documentTitle="You're in">
      <div className="flex flex-col items-center gap-3 text-center" role="status" aria-live="polite">
        <span className="grid size-14 place-items-center rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400" aria-hidden><Check className="size-7" /></span>
        <h1 className="text-[22px] font-bold tracking-tight text-foreground">You're in{name ? `, ${name}` : ""}</h1>
        {institution ? <p className="text-[14px] text-muted-foreground">{institution}</p> : null}
        <ul className="w-full space-y-1.5 rounded-xl border border-border bg-background px-4 py-3 text-left text-[13px]">
          <li className="flex items-center gap-2"><Check className="size-3.5 text-emerald-500" aria-hidden />Signed in</li>
          <li className="flex items-center gap-2"><Check className="size-3.5 text-emerald-500" aria-hidden />Joined {institution || "your institute"}</li>
          <li className="flex items-center gap-2"><Loader2 className="size-3.5 animate-spin text-primary" aria-hidden />Opening your workspace…</li>
        </ul>
        <Button className="h-11 w-full rounded-xl" onClick={() => window.location.assign(href)}>Continue to dashboard</Button>
      </div>
    </AuthCardLayout>
  );
}
