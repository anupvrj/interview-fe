"use client";

import { BlockedState } from "@/components/b2b/states";
import { practiceNoticeCopy, type PracticeNotice } from "./practiceDisplay";

/** Why this practice round can't start in the institute workspace, and when it can. */
export function PracticeLimitNotice({ notice, timeZone, className }: { notice: PracticeNotice; timeZone?: string; className?: string }) {
  const copy = practiceNoticeCopy(notice, timeZone);
  return (
    <BlockedState
      className={className}
      title={copy.title}
      description={
        <>
          <p>{copy.body}</p>
          {copy.usage ? <p className="mt-1 font-medium text-foreground">{copy.usage}</p> : null}
        </>
      }
      who={copy.next}
    />
  );
}
