"use client";

import { useEffect } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { SkeletonRows } from "@/components/b2b";

/** Old Settings page: each tab now has its own page in the menu. Keeps old links and bookmarks working. */
const TAB_TO_SEGMENT: Record<string, string> = { practice: "configuration", academic: "academic", team: "team", activity: "activity" };

export default function InstituteSettingsRedirect() {
  const { institutionId } = useParams() as { institutionId: string };
  const search = useSearchParams();
  const router = useRouter();
  useEffect(() => {
    const segment = TAB_TO_SEGMENT[search.get("tab") ?? "practice"] ?? "configuration";
    router.replace(`/dashboard/institute/${institutionId}/${segment}`);
  }, [institutionId, router, search]);
  return <SkeletonRows rows={4} />;
}
