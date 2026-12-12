"use client";

import { useInstituteWorkspace } from "./useInstituteWorkspace";

/**
 * "Ready · N credits" on the interview and coding setup headers. In the institute workspace the
 * institute pays, so it says only "Ready" (no credit balance).
 */
export function PracticeReadyBadge({ creditsAvailable }: { creditsAvailable?: number | null }) {
  const { inWorkspace } = useInstituteWorkspace();
  return (
    <span data-testid="ready-badge" className="inline-flex w-fit items-center gap-2.5 rounded-xl border border-emerald-500/30 bg-emerald-500/[0.07] px-3.5 py-2.5 text-[13px] text-foreground">
      <span className="relative flex size-2"><span className="absolute inline-flex size-full animate-ping rounded-full bg-emerald-500 opacity-60" /><span className="relative inline-flex size-2 rounded-full bg-emerald-500" /></span>
      {inWorkspace ? (
        "Ready"
      ) : (
        <>Ready · <b className="font-[family-name:var(--font-geist-mono)] font-medium">{(creditsAvailable || 0).toLocaleString()}</b> credits</>
      )}
    </span>
  );
}

