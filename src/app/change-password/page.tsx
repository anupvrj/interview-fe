"use client";

import { useState } from "react";
import { useUser } from "@clerk/nextjs";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AuthCardLayout } from "@/components/app/AuthCardLayout";
import { TextField } from "@/components/b2b/form";
import { B2BApiError, membersApi } from "@/lib/b2b/api";

/** First sign-in with a temporary password: choose your own before anything else. */
export default function ChangePasswordPage() {
  const { isLoaded } = useUser();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    const e: Record<string, string> = {};
    if (!current) e.current = "Enter the temporary password you were given";
    if (next.length < 10) e.next = "Use at least 10 characters";
    else if (!/[A-Za-z]/.test(next) || !/\d/.test(next)) e.next = "Use letters and numbers";
    else if (next === current) e.next = "Choose a different password from the temporary one";
    if (confirm !== next) e.confirm = "The passwords don't match";
    setErrors(e);
    if (Object.keys(e).length) return;
    setSaving(true);
    try {
      await membersApi.changeTemporaryPassword(current, next);
      // Other sessions were signed out; this one stays. Full load so the profile is fetched fresh.
      window.location.assign("/dashboard");
    } catch (err) {
      const b = err instanceof B2BApiError ? err : null;
      if (b?.code === "WRONG_PASSWORD") setErrors({ current: b.message });
      else if (b?.code === "NOT_REQUIRED") window.location.assign("/dashboard");
      else setErrors({ [b?.field === "currentPassword" ? "current" : "next"]: b?.message || "That password can't be used. Try another." });
    } finally {
      setSaving(false);
    }
  };

  return (
    <AuthCardLayout title="Choose your password" subtitle="Your account was set up with a temporary password. Pick your own to continue.">
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
        className="space-y-4"
      >
        <TextField label="Temporary password" type="password" autoComplete="current-password" required value={current} onChange={setCurrent} error={errors.current} />
        <TextField label="New password" type="password" autoComplete="new-password" required value={next} onChange={setNext} hint="At least 10 characters, with letters and numbers." error={errors.next} />
        <TextField label="Confirm new password" type="password" autoComplete="new-password" required value={confirm} onChange={setConfirm} error={errors.confirm} />
        <Button type="submit" className="h-11 w-full rounded-xl" disabled={saving || !isLoaded}>
          {saving ? <Loader2 className="mr-2 size-4 animate-spin" aria-hidden /> : null}
          Save and continue
        </Button>
      </form>
    </AuthCardLayout>
  );
}
