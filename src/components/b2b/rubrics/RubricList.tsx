"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Archive, ArchiveRestore, ClipboardCheck, Eye, Pencil, Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/b2b/ConfirmDialog";
import { DataTable, type Column } from "@/components/b2b/DataTable";
import { controlClass } from "@/components/b2b/form";
import { PageHero, SectionCard, Toolbar } from "@/components/b2b/layout";
import { EmptyState } from "@/components/b2b/states";
import { StatusBadge } from "@/components/b2b/StatusBadge";
import { B2BApiError, RUBRIC_LIMITS, rubricApi, type RubricDto, type RubricInterviewType, type RubricStatus } from "@/lib/b2b/api";
import { cn } from "@/lib/utils";
import { ScheduleSectionTabs, rubricsHref } from "./RubricNav";
import { typesSummary } from "./rubricModel";

type StatusFilter = RubricStatus | "all";
const STATUS_OPTIONS: { value: StatusFilter; label: string }[] = [
  { value: "active", label: "Active" },
  { value: "archived", label: "Archived" },
  { value: "all", label: "All" },
];
const readStatus = (raw: string | null): StatusFilter => (raw === "archived" || raw === "all" ? raw : "active");

type Props = { institutionId: string; canManage: boolean; typeLabels: Record<RubricInterviewType, string> };

/**
 * The institute's rubrics. Reads every rubric once (there are at most a few dozen) and filters by
 * status here, so the counts in the header are always right.
 */
export function RubricList({ institutionId, canManage, typeLabels }: Props) {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const status = readStatus(params.get("status"));
  const base = rubricsHref(institutionId);

  const [items, setItems] = useState<RubricDto[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Kept after the dialog closes so its text doesn't change during the close animation.
  const [pending, setPending] = useState<{ rubric: RubricDto; action: "archive" | "restore" } | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const ask = (rubric: RubricDto, action: "archive" | "restore") => {
    setPending({ rubric, action });
    setConfirmOpen(true);
  };

  const load = useCallback(async () => {
    setError(null);
    try {
      setItems((await rubricApi.list(institutionId, { status: "all" })).items);
    } catch (e) {
      setError(e instanceof B2BApiError ? e.message : "Couldn't load rubrics");
    }
  }, [institutionId]);

  useEffect(() => {
    void load();
  }, [load]);

  const setStatus = (next: StatusFilter) => {
    const q = new URLSearchParams(params.toString());
    if (next === "active") q.delete("status");
    else q.set("status", next);
    const qs = q.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  };

  const active = items?.filter((r) => r.status === "active").length;
  const archived = items?.filter((r) => r.status === "archived").length;
  const inUse = items?.filter((r) => r.usedBy > 0).length;
  const atLimit = active !== undefined && active >= RUBRIC_LIMITS.activePerInstitute;
  const rows = useMemo(() => (items ?? []).filter((r) => status === "all" || r.status === status), [items, status]);

  const runAction = async () => {
    if (!pending) return;
    const { rubric, action } = pending;
    try {
      await (action === "archive" ? rubricApi.archive(institutionId, rubric.familyId) : rubricApi.restore(institutionId, rubric.familyId));
      toast.success(`${rubric.name} ${action === "archive" ? "archived" : "restored"}`);
      setConfirmOpen(false);
      void load();
    } catch (e) {
      setConfirmOpen(false);
      toast.error(e instanceof B2BApiError ? e.message : `Couldn't ${action} the rubric`);
    }
  };

  const newButton = (label: string) => (
    <Button asChild={!atLimit} disabled={atLimit} title={atLimit ? `You can have up to ${RUBRIC_LIMITS.activePerInstitute} active rubrics` : undefined}>
      {atLimit ? (
        <span>
          <Plus className="mr-2 size-4" aria-hidden />
          {label}
        </span>
      ) : (
        <Link href={`${base}/new`}>
          <Plus className="mr-2 size-4" aria-hidden />
          {label}
        </Link>
      )}
    </Button>
  );

  const columns: Column<RubricDto>[] = [
    {
      key: "name",
      header: "Rubric",
      sortValue: (r) => r.name.toLowerCase(),
      cell: (r) => (
        <div className="min-w-0">
          <Link href={`${base}/${r.familyId}`} className="break-words font-semibold text-foreground hover:text-primary hover:underline">
            {r.name}
          </Link>
          <p className="mt-0.5 break-words text-[12.5px] text-muted-foreground">{typesSummary(r.interviewTypes, typeLabels)}</p>
        </div>
      ),
    },
    { key: "criteria", header: "Criteria", align: "right", sortValue: (r) => r.criteria.length, cell: (r) => <span className="tabular-nums">{r.criteria.length}</span> },
    { key: "version", header: "Versions", align: "right", sortValue: (r) => r.version, cell: (r) => <span className="tabular-nums">{r.version}</span> },
    {
      key: "usedBy",
      header: "Used by",
      align: "right",
      sortValue: (r) => r.usedBy,
      cell: (r) => (
        <span className="tabular-nums">
          {r.usedBy} <span className="text-muted-foreground">{r.usedBy === 1 ? "interview" : "interviews"}</span>
        </span>
      ),
    },
    { key: "status", header: "Status", cell: (r) => <StatusBadge status={r.status} /> },
    {
      key: "actions",
      header: "Actions",
      align: "right",
      hideOnMobile: true,
      cell: (r) => <RowActions rubric={r} href={`${base}/${r.familyId}`} canManage={canManage} onAction={(action) => ask(r, action)} />,
    },
  ];

  const archiving = pending?.action === "archive";
  return (
    <>
      <PageHero
        eyebrow="Scheduled interviews"
        title="Scoring"
        accent="rubrics"
        description="A rubric lists what you want each student scored on. Pick one when you schedule an AI interview, and the results show a score and evidence for every criterion."
        actions={canManage ? newButton("New rubric") : undefined}
        kpis={[
          { label: "Active", value: active === undefined ? "—" : `${active} / ${RUBRIC_LIMITS.activePerInstitute}`, hint: "Can be picked when scheduling" },
          { label: "In use", value: inUse === undefined ? "—" : String(inUse), definition: "Rubrics picked by at least one scheduled interview that isn't cancelled." },
          { label: "Archived", value: archived === undefined ? "—" : String(archived), hint: "Kept for past results" },
        ]}
      />
      <ScheduleSectionTabs institutionId={institutionId} value="rubrics" />
      {atLimit && canManage ? (
        <p role="status" className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-[13.5px] text-foreground">
          You have {RUBRIC_LIMITS.activePerInstitute} active rubrics, the most allowed. Archive one you no longer use to add another.
        </p>
      ) : null}
      <SectionCard bodyClassName="p-0">
        <Toolbar className="border-b border-border p-4">
          <label className="flex min-w-0 flex-col gap-1 text-[12px] font-medium text-muted-foreground sm:w-44">
            Status
            <select className={cn(controlClass, "h-10")} value={status} onChange={(e) => setStatus(readStatus(e.target.value))}>
              {STATUS_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>
        </Toolbar>
        <DataTable
          rows={rows}
          columns={columns}
          rowKey={(r) => r.familyId}
          loading={!items && !error}
          error={error}
          onRetry={() => void load()}
          caption="Rubrics"
          mobileActions={(r) => <RowActions rubric={r} href={`${base}/${r.familyId}`} canManage={canManage} onAction={(action) => ask(r, action)} labelled />}
          empty={
            items?.length ? (
              <EmptyState icon={ClipboardCheck} title={status === "archived" ? "No archived rubrics" : "No active rubrics"} description="Change the status filter to see the others." />
            ) : (
              <EmptyState
                icon={ClipboardCheck}
                title="No rubrics yet"
                description={
                  canManage
                    ? "Write down what a good answer looks like, for example communication, problem solving and technical depth, with a weight for each. Start from a sample and edit it in a minute."
                    : "Your interview managers haven't written any rubrics yet."
                }
                action={canManage ? newButton("Create your first rubric") : undefined}
              />
            )
          }
        />
      </SectionCard>

      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title={`${archiving ? "Archive" : "Restore"} ${pending?.rubric.name ?? "rubric"}?`}
        description={
          archiving
            ? "It can't be picked for new interviews. Interviews already using it keep their copy, and their results stay as they are. You can restore it later."
            : "It can be picked again when scheduling an AI interview."
        }
        confirmLabel={archiving ? "Archive rubric" : "Restore rubric"}
        onConfirm={runAction}
      />
    </>
  );
}

/** Edit/view plus archive or restore. Icon buttons in the table; `labelled` buttons on the phone cards. */
function RowActions({ rubric, href, canManage, onAction, labelled }: { rubric: RubricDto; href: string; canManage: boolean; onAction: (a: "archive" | "restore") => void; labelled?: boolean }) {
  const editable = canManage && rubric.status === "active";
  const size = labelled ? "sm" : "icon";
  const variant = labelled ? "outline" : "ghost";
  const cls = labelled ? "h-9 rounded-lg" : undefined;
  const item = (Icon: typeof Pencil, label: string) => (
    <>
      <Icon className={labelled ? "mr-1.5 size-4" : "size-4"} aria-hidden />
      {labelled ? label : null}
    </>
  );
  const restore = rubric.status === "archived";
  return (
    <div className={labelled ? "flex flex-wrap gap-2" : "flex justify-end gap-1"}>
      <Button asChild variant={variant} size={size} className={cls} aria-label={`${editable ? "Edit" : "View"} ${rubric.name}`}>
        <Link href={href}>{editable ? item(Pencil, "Edit") : item(Eye, "View")}</Link>
      </Button>
      {canManage ? (
        <Button type="button" variant={variant} size={size} className={cls} onClick={() => onAction(restore ? "restore" : "archive")} aria-label={`${restore ? "Restore" : "Archive"} ${rubric.name}`}>
          {restore ? item(ArchiveRestore, "Restore") : item(Archive, "Archive")}
        </Button>
      ) : null}
    </div>
  );
}
