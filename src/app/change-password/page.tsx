"use client";

import { useState } from "react";
import { useClerk, useUser } from "@clerk/nextjs";
import { Check, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AuthCardLayout } from "@/components/app/AuthCardLayout";
import { TextField } from "@/components/b2b/form";
import { B2BApiError, membersApi } from "@/lib/b2b/api";
import { passwordChecks } from "@/lib/b2b/password";
import { cn } from "@/lib/utils";

/**
 * First sign-in with a temporary password: choose your own. They just signed in with the temporary
 * one, so it isn't asked again. Forgotten later? The sign-in page resets it with an email code.
 */
export default function ChangePasswordPage() {
  const { isLoaded } = useUser();
  const { signOut } = useClerk();
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const checks = passwordChecks(next);

  const submit = async () => {
    const e: Record<string, string> = {};
    if (!checks.every((c) => c.ok)) e.next = "Use at least 10 characters with letters and numbers";
    if (confirm !== next) e.confirm = "The passwords don't match";
    setErrors(e);
    if (Object.keys(e).length) return;
    setSaving(true);
    try {
      await membersApi.changeTemporaryPassword("", next);
      // Other sessions were signed out; this one stays. Full load so the profile is fetched fresh.
      window.location.assign("/dashboard");
    } catch (err) {
      const b = err instanceof B2BApiError ? err : null;
      if (b?.code === "NOT_REQUIRED") window.location.assign("/dashboard");
      else setErrors({ next: b?.message || "That password can't be used. Try another." });
    } finally {
      setSaving(false);
    }
  };

  return (
    <AuthCardLayout title="Choose your password" subtitle="You signed in with the temporary password from your placement office. Pick your own to continue." footer={<button type="button" onClick={() => void signOut({ redirectUrl: "/sign-in-email" })} className="font-medium text-primary hover:underline">Not you? Sign out</button>}>
      <form noValidate onSubmit={(e) => { e.preventDefault(); void submit(); }} className="space-y-4">
        <TextField label="New password" type="password" autoComplete="new-password" required value={next} onChange={setNext} error={errors.next} />
        <ul className="-mt-1 space-y-1" aria-label="Password rules">
          {checks.map((c) => (
            <li key={c.label} className={cn("flex items-center gap-2 text-[12.5px]", c.ok ? "text-foreground" : "text-muted-foreground")}>
              <span className={cn("grid size-4 place-items-center rounded-full", c.ok ? "bg-emerald-500/20 text-emerald-600 dark:text-emerald-400" : "bg-muted")} aria-hidden><Check className="size-2.5" /></span>
              {c.label}
            </li>
          ))}
        </ul>
        <TextField label="Confirm new password" type="password" autoComplete="new-password" required value={confirm} onChange={setConfirm} error={errors.confirm} />
        <Button type="submit" className="h-11 w-full rounded-xl" disabled={saving || !isLoaded}>
          {saving ? <Loader2 className="mr-2 size-4 animate-spin" aria-hidden /> : null}
          Save and continue
        </Button>
        <p className="text-center text-[12px] text-muted-foreground">You'll be signed out of other devices.</p>
      </form>
    </AuthCardLayout>
  );
}
