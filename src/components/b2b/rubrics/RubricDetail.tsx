"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArchiveRestore, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/b2b/ConfirmDialog";
import { PageHero, SectionCard } from "@/components/b2b/layout";
import { BlockedState, EmptyState, ErrorState, Skeleton } from "@/components/b2b/states";
import { StatusBadge } from "@/components/b2b/StatusBadge";
import { B2BApiError, rubricApi, type RubricDetailDto, type RubricInterviewType } from "@/lib/b2b/api";
import { CriteriaList } from "./CriteriaList";
import { RubricForm } from "./RubricForm";
import { rubricsHref } from "./RubricNav";
import { formFromRubric, typesSummary } from "./rubricModel";

type Props = { institutionId: string; familyId: string; canManage: boolean; typeLabels: Record<RubricInterviewType, string>; onLoaded?: (name: string) => void };

const dateTime = (iso: string) => {
  const ms = Date.parse(iso);
  return Number.isNaN(ms) ? "—" : new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(ms);
};

/**
 * One rubric: the edit form (saving makes a new version) and its version history. Archived
 * rubrics, and staff who can't manage rubrics, get a read-only view.
 */
export function RubricDetail({ institutionId, familyId, canManage, typeLabels, onLoaded }: Props) {
  const base = rubricsHref(institutionId);
  const [rubric, setRubric] = useState<RubricDetailDto | null>(null);
  const [error, setError] = useState<{ message: string; status?: number } | null>(null);
  const [restoreOpen, setRestoreOpen] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      const dto = await rubricApi.get(institutionId, familyId);
      setRubric(dto);
      onLoaded?.(dto.name);
    } catch (e) {
      const b = e instanceof B2BApiError ? e : null;
      setError({ message: b?.message ?? "Couldn't load this rubric", status: b?.status });
    }
  }, [institutionId, familyId, onLoaded]);

  useEffect(() => {
    void load();
  }, [load]);

  if (error) {
    return (
      <SectionCard>
        {error.status === 404 ? (
          <EmptyState title="This rubric doesn't exist" description="It may belong to another institute, or the link is wrong." action={<Button asChild><Link href={base}>Back to rubrics</Link></Button>} />
        ) : (
          <ErrorState message={error.message} onRetry={() => void load()} />
        )}
      </SectionCard>
    );
  }
  if (!rubric) return <Skeleton className="h-[480px] w-full rounded-[18px]" />;

  const archived = rubric.status === "archived";
  const editable = canManage && !archived;
  const restore = async () => {
    try {
      await rubricApi.restore(institutionId, familyId);
      toast.success(`${rubric.name} restored`);
      await load();
    } catch (e) {
      toast.error(e instanceof B2BApiError ? e.message : "Couldn't restore the rubric");
    }
  };

  return (
    <>
      <PageHero
        eyebrow={`Rubric · version ${rubric.version}`}
        title={rubric.name}
        description={rubric.description || undefined}
        kpis={[
          { label: "Criteria", value: String(rubric.criteria.length) },
          { label: "Versions", value: String(rubric.versions.length || rubric.version) },
          { label: "Used by", value: String(rubric.usedBy), hint: rubric.usedBy === 1 ? "interview" : "interviews" },
        ]}
      />
      {archived ? (
        <BlockedState
          tone="neutral"
          title="This rubric is archived"
          description="It can't be picked for new interviews or edited. Interviews that already use it keep their copy."
          action={
            canManage ? (
              <Button type="button" variant="outline" onClick={() => setRestoreOpen(true)}>
                <ArchiveRestore className="mr-2 size-4" aria-hidden />
                Restore
              </Button>
            ) : undefined
          }
        />
      ) : null}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_300px] lg:items-start">
        <SectionCard title={editable ? "Edit rubric" : "Rubric"} description={editable ? undefined : `For ${typesSummary(rubric.interviewTypes, typeLabels).toLowerCase()}.`}>
          {editable ? (
            <RubricForm
              key={rubric.version}
              initial={formFromRubric(rubric)}
              typeLabels={typeLabels}
              submitLabel={`Save as version ${rubric.version + 1}`}
              requireChanges
              note={
                <>
                  Saving creates version {rubric.version + 1}. Version {rubric.version} stays in the history. Interviews already published keep the version they were given; drafts pick up the
                  newest version when you publish them.
                </>
              }
              cancelHref={base}
              onSubmit={async (input) => {
                const dto = await rubricApi.update(institutionId, familyId, { ...input, expectedVersion: rubric.version });
                toast.success(`Saved as version ${dto.version}`);
                await load();
              }}
              describeError={(e) =>
                e.code === "RUBRIC_CHANGED" || e.code === "RUBRIC_ARCHIVED" ? (
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                    <span>
                      {e.code === "RUBRIC_CHANGED"
                        ? "Someone else saved a newer version of this rubric while you were editing. Reload to see it, then make your changes again."
                        : "Someone archived this rubric while you were editing, so it can't be changed. Reload to see it."}
                    </span>
                    <Button type="button" variant="outline" className="shrink-0" onClick={() => void load()}>
                      <RefreshCw className="mr-2 size-4" aria-hidden />
                      Reload
                    </Button>
                  </div>
                ) : null
              }
            />
          ) : (
            <ReadOnlyRubric rubric={rubric} typeLabels={typeLabels} />
          )}
        </SectionCard>
        <VersionHistory rubric={rubric} />
      </div>

      <ConfirmDialog
        open={restoreOpen}
        onOpenChange={setRestoreOpen}
        title={`Restore ${rubric.name}?`}
        description="It can be picked again when scheduling an AI interview, and edited."
        confirmLabel="Restore rubric"
        onConfirm={restore}
      />
    </>
  );
}

function ReadOnlyRubric({ rubric, typeLabels }: { rubric: RubricDetailDto; typeLabels: Record<RubricInterviewType, string> }) {
  return (
    <div className="space-y-4">
      <dl className="grid gap-x-8 gap-y-3 text-[13.5px] sm:grid-cols-2">
        <div className="min-w-0">
          <dt className="text-[12px] font-medium uppercase tracking-wide text-muted-foreground">Interview types</dt>
          <dd className="mt-0.5 break-words text-foreground">{typesSummary(rubric.interviewTypes, typeLabels)}</dd>
        </div>
        <div className="min-w-0">
          <dt className="text-[12px] font-medium uppercase tracking-wide text-muted-foreground">Status</dt>
          <dd className="mt-0.5">
            <StatusBadge status={rubric.status} />
          </dd>
        </div>
      </dl>
      <CriteriaList criteria={rubric.criteria} />
    </div>
  );
}

function VersionHistory({ rubric }: { rubric: RubricDetailDto }) {
  return (
    <SectionCard title="Version history" description="Each save makes a new version. Published interviews keep the version they were given.">
      {rubric.versions.length ? (
        <ol className="space-y-2">
          {rubric.versions.map((v) => (
            <li key={v.version} className="flex items-start justify-between gap-3 rounded-lg border border-border px-3 py-2 text-[13px]">
              <span className="min-w-0">
                <span className="block font-medium text-foreground">Version {v.version}</span>
                <span className="block break-words text-[12px] text-muted-foreground">
                  {dateTime(v.createdAt)}
                  {v.updatedByName ? ` · ${v.updatedByName}` : ""}
                </span>
              </span>
              {v.version === rubric.version ? <StatusBadge status="active" label="Current" /> : null}
            </li>
          ))}
        </ol>
      ) : (
        <p className="text-[13px] text-muted-foreground">Only one version so far.</p>
      )}
    </SectionCard>
  );
}
