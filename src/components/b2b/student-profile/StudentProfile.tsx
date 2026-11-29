"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Info, UserX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { B2BPage, EmptyState, ErrorState, ExportButton, PageHero, PageTabPanel, PageTabs, SectionCard, Skeleton, StatusBadge, usePageTab, type Kpi } from "@/components/b2b";
import { B2BApiError, studentProfileApi, type StudentProfileDto } from "@/lib/b2b/api";
import { zoneLabel } from "@/lib/b2b/scheduleForm";
import { Allowance } from "./Allowance";
import { InterviewsTable } from "./InterviewsTable";
import { ResumesTable } from "./ResumesTable";
import { ScoreTrend } from "./ScoreTrend";
import { Timeline } from "./Timeline";
import { joinedLine } from "./display";

const TABS = ["overview", "interviews", "resumes", "timeline"] as const;
const RECENT = 5;

type Props = { institutionId: string; clerkId: string; canExport: boolean };

function profileKpis(d: StudentProfileDto): Kpi[] {
  const s = d.summary;
  const r = d.usage.resumes;
  return [
    { label: "Scheduled done", value: `${s.scheduledCompleted} / ${s.scheduledAssigned}`, hint: `${s.scheduledMissed} missed`, definition: "Scheduled interviews completed out of those assigned." },
    { label: "Practice done", value: String(s.practiceCompleted), hint: "Institute practice", definition: "Self-practice interviews completed in the institute workspace." },
    { label: "Average score", value: s.averageScore == null ? "—" : s.averageScore.toFixed(1), hint: "Last 90 days", definition: "Average report score of completed interviews in the last 90 days." },
    { label: "Resumes", value: String(s.resumes), hint: r.enabled && r.limit != null ? `${r.limit} allowed` : undefined },
  ];
}

function Header({ d, base }: { d: StudentProfileDto; base: string }) {
  const s = d.student;
  const joined = joinedLine(s, d.usage.timezone);
  return (
    <div className="space-y-3">
      <p className="flex flex-wrap items-center gap-2">
        <StatusBadge status={s.status} />
        <span className="break-all">{s.email}</span>
      </p>
      {joined ? <p>{joined}</p> : null}
      {d.batches.length ? (
        <ul className="flex flex-wrap gap-2" aria-label="Batches">
          {d.batches.map((b) => (
            <li key={b.id}>
              <Link
                href={`${base}/batches/${encodeURIComponent(b.id)}`}
                className="inline-flex max-w-full items-center gap-1.5 truncate rounded-full border border-border bg-background px-3 py-1 text-[12.5px] font-medium text-foreground hover:border-primary hover:text-primary"
              >
                {b.name}
                {b.status === "archived" ? <span className="text-muted-foreground">(archived)</span> : null}
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p>Not in a batch yet.</p>
      )}
      {s.linkedPersonalAccount ? (
        <p className="flex items-start gap-1.5 text-[13px]">
          <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
          This student also has a personal account. Only activity in the institute workspace is shown.
        </p>
      ) : null}
    </div>
  );
}

/** Staff view of one student: membership, allowance, interviews, resumes and activity, all from the institute workspace only. */
export function StudentProfile({ institutionId, clerkId, canExport }: Props) {
  const base = `/dashboard/institute/${institutionId}`;
  const [tab, setTab] = usePageTab(TABS, "overview");
  const [data, setData] = useState<StudentProfileDto | null>(null);
  const [error, setError] = useState<{ message: string; status?: number } | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      setData(await studentProfileApi.get(institutionId, clerkId));
    } catch (e) {
      const b = e instanceof B2BApiError ? e : null;
      setError({ message: b?.message ?? "Couldn't load this student", status: b?.status });
    }
  }, [institutionId, clerkId]);

  useEffect(() => {
    void load();
  }, [load]);

  const name = data ? data.student.name || data.student.email || "Student" : "…";
  const breadcrumb = [{ label: "Students", href: `${base}/candidates` }, { label: name }];

  if (error) {
    return (
      <B2BPage breadcrumb={breadcrumb}>
        <SectionCard>
          {error.status === 404 ? (
            <EmptyState
              icon={UserX}
              title="This student isn't in your institute"
              description="They may have been removed, or the link is for another institute."
              action={
                <Button asChild>
                  <Link href={`${base}/candidates`}>Back to students</Link>
                </Button>
              }
            />
          ) : (
            <ErrorState message={error.message} onRetry={() => void load()} />
          )}
        </SectionCard>
      </B2BPage>
    );
  }
  if (!data) {
    return (
      <B2BPage breadcrumb={breadcrumb}>
        <div aria-busy="true" aria-label="Loading student" className="space-y-5">
          <Skeleton className="h-56 w-full rounded-2xl" />
          <Skeleton className="h-12 w-full rounded-xl" />
          <Skeleton className="h-64 w-full rounded-2xl" />
        </div>
      </B2BPage>
    );
  }

  const tz = data.usage.timezone;
  const who = { name: data.student.name, email: data.student.email };
  const timeline = (items: StudentProfileDto["timeline"]) => <Timeline items={items} base={base} clerkId={clerkId} who={who} timeZone={tz} />;

  return (
    <B2BPage breadcrumb={breadcrumb}>
      <PageHero
        eyebrow="Student"
        title={name}
        description={<Header d={data} base={base} />}
        actions={canExport ? <ExportButton label="Export activity" run={() => studentProfileApi.exportActivity(institutionId, clerkId)} /> : undefined}
        kpis={profileKpis(data)}
      />
      <PageTabs
        label="Student sections"
        idBase="student-sections"
        value={tab}
        onChange={setTab}
        tabs={[
          { key: "overview", label: "Overview" },
          { key: "interviews", label: "Interviews", count: data.interviews.length },
          { key: "resumes", label: "Resumes", count: data.resumes.length },
          { key: "timeline", label: "Timeline" },
        ]}
      />

      <PageTabPanel idBase="student-sections" tabKey={tab} className="space-y-5 lg:space-y-6">
      {tab === "overview" ? (
          <>
            <div className="grid gap-5 lg:grid-cols-2 lg:gap-6">
              <Allowance practice={data.usage.practice} resumes={data.usage.resumes} timeZone={tz} />
              <ScoreTrend trend={data.trend} />
            </div>
            <SectionCard
              eyebrow="Activity"
              title="Latest activity"
              actions={
                data.timeline.length > RECENT ? (
                  <Button variant="outline" onClick={() => setTab("timeline")}>
                    See all activity
                  </Button>
                ) : undefined
              }
            >
              {timeline(data.timeline.slice(0, RECENT))}
            </SectionCard>
          </>
        ) : null}
        {tab === "interviews" ? (
          <SectionCard bodyClassName="p-0">
            <InterviewsTable rows={data.interviews} base={base} clerkId={clerkId} who={who} timeZone={tz} />
          </SectionCard>
        ) : null}
        {tab === "resumes" ? (
          <SectionCard
            title="Resumes"
            description="Only resumes made in the institute workspace."
          >
            <ResumesTable rows={data.resumes} base={base} clerkId={clerkId} who={who} timeZone={tz} />
          </SectionCard>
        ) : null}
        {tab === "timeline" ? (
          <SectionCard title="Timeline" description={`Times in ${zoneLabel(tz)}.`}>
            {timeline(data.timeline)}
          </SectionCard>
        ) : null}
      </PageTabPanel>
    </B2BPage>
  );
}
