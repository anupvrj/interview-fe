"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { useQueryClient } from "@tanstack/react-query";
import { SuperAdminPageHeader } from "@/components/super-admin/SuperAdminPageHeader";
import { AtsScoreTab } from "@/components/super-admin/resume-analysis/AtsScoreTab";
import { JobMatchTab } from "@/components/super-admin/resume-analysis/JobMatchTab";
import { TestersCard } from "@/components/super-admin/resume-analysis/TestersCard";
import { countLive } from "@/components/super-admin/resume-analysis/status";
import type { SaveChange } from "@/components/super-admin/resume-analysis/types";
import { useRequirePlatformAdmin } from "@/components/blog-admin/useRequirePlatformAdmin";
import { RESUME_ANALYSIS_CONFIG_QUERY_KEY } from "@/hooks/useResumeAnalysisConfig";
import { adminApi, type AdminResumeAnalysisSettings } from "@/lib/api";
import { getApiErrorMessage } from "@/lib/api-error-message";
import { cn } from "@/lib/utils";

type TabId = "ats" | "jobMatch";

const TABS: Array<{ id: TabId; label: string }> = [
  { id: "ats", label: "ATS score" },
  { id: "jobMatch", label: "Job match" },
];

/** How many items in each tab reach every user (Live or Beta). */
function tabCounts(data: AdminResumeAnalysisSettings): Record<TabId, { live: number; total: number }> {
  const toolsIn = (tab: TabId) => data.features.filter((f) => f.tab === tab);
  return {
    ats: countLive([...data.ats.flatMap((c) => c.checks), ...toolsIn("ats")]),
    jobMatch: countLive([...data.jobMatch, ...toolsIn("jobMatch")]),
  };
}

export default function ResumeAnalysisChecksPage() {
  const { authorized, loading } = useRequirePlatformAdmin();
  const queryClient = useQueryClient();
  const [data, setData] = useState<AdminResumeAnalysisSettings | null>(null);
  const [tab, setTab] = useState<TabId>("ats");
  const [savingKey, setSavingKey] = useState<string | null>(null);

  useEffect(() => {
    if (!authorized) return;
    adminApi
      .getResumeAnalysisSettings()
      .then(setData)
      .catch((e) => toast.error(getApiErrorMessage(e, "Couldn't load the settings")));
  }, [authorized]);

  const save = useCallback<SaveChange>(
    async (key, patch, label) => {
      setSavingKey(key);
      try {
        setData(await adminApi.updateResumeAnalysisSettings(patch));
        // An editor open in this browser picks the change up without a reload.
        void queryClient.invalidateQueries({ queryKey: RESUME_ANALYSIS_CONFIG_QUERY_KEY });
        toast.success(label);
      } catch (e) {
        toast.error(getApiErrorMessage(e, "Couldn't save"));
      } finally {
        setSavingKey(null);
      }
    },
    [queryClient],
  );

  if (loading || !authorized || !data) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-primary" />
      </div>
    );
  }

  const counts = tabCounts(data);

  return (
    <div className="space-y-6">
      <SuperAdminPageHeader
        title="ATS & Job Match Checks"
        description="Give each check and editor tool a status, as on Features: Disabled (Super Admin only), Enabled (admins and testers), Live (everyone) or Beta (everyone, with a Beta tag). The editor follows within about 30 seconds; scores pick up check changes on their next check."
      />

      <TestersCard testers={data.testers} savingKey={savingKey} save={save} />

      <div className="flex gap-1 border-b border-border" role="tablist" aria-label="Settings area">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            id={`tab-${t.id}`}
            aria-selected={tab === t.id}
            aria-controls={`panel-${t.id}`}
            onClick={() => setTab(t.id)}
            className={cn(
              "-mb-px flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium transition-colors",
              tab === t.id
                ? "border-primary text-foreground"
                : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            {t.label}
            <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] tabular-nums text-muted-foreground">
              {counts[t.id].live}/{counts[t.id].total} live
            </span>
          </button>
        ))}
      </div>

      <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`}>
        {tab === "ats" ? (
          <AtsScoreTab data={data} savingKey={savingKey} save={save} />
        ) : (
          <JobMatchTab data={data} savingKey={savingKey} save={save} />
        )}
      </div>
    </div>
  );
}
