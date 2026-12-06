"use client";

import { useState } from "react";
import { Loader2, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { B2BApiError, resultsApi } from "@/lib/b2b/api";
import { NOT_ASSESSABLE_TEXT } from "./display";

function regenerateError(e: unknown): string {
  if (e instanceof B2BApiError) {
    if (e.status === 429 || e.code === "RATE_LIMITED") return "You've tried this several times in the last few minutes. Please wait ten minutes and try again.";
    if (e.code === "NOT_ASSESSABLE") return NOT_ASSESSABLE_TEXT;
    if (e.code === "NOT_COMPLETED") return "This student hasn't finished the interview yet, so there is nothing to assess.";
    return e.message;
  }
  return "Couldn't regenerate the assessment. Please try again.";
}

/** Runs the institute assessment again for one student, then asks the page to reload. */
export function RegenerateButton({ institutionId, assignmentId, clerkId, onDone }: { institutionId: string; assignmentId: string; clerkId: string; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async () => {
    setBusy(true);
    setError(null);
    try {
      const { status } = await resultsApi.regenerate(institutionId, assignmentId, clerkId);
      if (status === "complete") toast.success("Assessment ready");
      else toast.error("The assessment failed again. Please try later.");
      onDone();
    } catch (e) {
      setError(regenerateError(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="space-y-2">
      <Button type="button" variant="outline" onClick={() => void run()} disabled={busy}>
        {busy ? <Loader2 className="mr-2 size-4 animate-spin" aria-hidden /> : <RefreshCw className="mr-2 size-4" aria-hidden />}
        {busy ? "Regenerating… (up to two minutes)" : "Regenerate assessment"}
      </Button>
      {error ? (
        <p role="alert" className="text-[13px] text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}
