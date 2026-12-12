"use client";

import { Suspense } from "react";
import { B2BPage, SkeletonRows } from "@/components/b2b";
import { InstituteUsage } from "@/components/b2b/super/InstituteUsage";

/** Super admin: usage across all institutes (B2B Phase 10). The range lives in the URL. */
export default function SuperAdminInstituteUsagePage() {
  return (
    <Suspense
      fallback={
        <B2BPage>
          <SkeletonRows rows={6} />
        </B2BPage>
      }
    >
      <InstituteUsage />
    </Suspense>
  );
}
