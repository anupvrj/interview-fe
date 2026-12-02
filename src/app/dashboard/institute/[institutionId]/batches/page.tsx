"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams, usePathname, useRouter, useSearchParams } from "next/navigation";
import { Archive, ArchiveRestore, Eye, Layers, Pencil, Plus, Search } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { B2BPage, ConfirmDialog, DataTable, EmptyState, ExportButton, PageHero, SectionCard, SelectControl, StatusBadge, Toolbar, controlClass, type Column } from "@/components/b2b";
import { BatchForm } from "@/components/b2b/BatchForm";
import { useActiveRole } from "@/components/roles/ActiveRoleProvider";
import { B2BApiError, rosterApi, type AcademicConfig, type BatchDto, type BatchListDto } from "@/lib/b2b/api";
import { instituteCaps } from "@/lib/b2b/caps";
import { cn } from "@/lib/utils";

const PAGE_SIZE = 25;
const STATUS_OPTIONS = [
  { value: "active", label: "Active" },
  { value: "archived", label: "Archived" },
  { value: "all", label: "All" },
];

function academicLine(b: BatchDto) {
  return [b.degree, b.department, b.specialisation, b.section && `Sec ${b.section}`].filter(Boolean).join(" · ");
}
function yearLine(b: BatchDto) {
  return [b.academicYear, b.studyYear && `Year ${b.studyYear}`, b.semester && `Sem ${b.semester}`, b.graduationYear && `Grad ${b.graduationYear}`].filter(Boolean).join(" · ");
}

/** Batches: academic groups of students, within the plan's active-batch limit. */
export default function InstituteBatchesPage() {
  const { institutionId } = useParams() as { institutionId: string };
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const caps = instituteCaps(useActiveRole()?.profile);

  const filters = useMemo(
    () => ({
      q: params.get("q") ?? "",
      status: params.get("status") ?? "active",
      department: params.get("department") ?? "",
      academicYear: params.get("academicYear") ?? "",
      studyYear: params.get("studyYear") ?? "",
      page: Number(params.get("page") ?? 1) || 1,
    }),
    [params],
  );
  const setFilter = (patch: Partial<Record<keyof typeof filters, string | number | null>>) => {
    const next = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(patch)) {
      if (v === null || v === "" || (k === "status" && v === "active") || (k === "page" && v === 1)) next.delete(k);
      else next.set(k, String(v));
    }
    if (!("page" in patch)) next.delete("page");
    const qs = next.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  };

  const [data, setData] = useState<BatchListDto | null>(null);
  const [academic, setAcademic] = useState<AcademicConfig | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState(filters.q);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<BatchDto | null>(null);
  const [archiving, setArchiving] = useState<BatchDto | null>(null);

  const query = { q: filters.q, status: filters.status, department: filters.department, academicYear: filters.academicYear, studyYear: filters.studyYear };

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setData(await rosterApi.batches(institutionId, { ...query, page: filters.page, pageSize: PAGE_SIZE }));
    } catch (e) {
      setError(e instanceof B2BApiError ? e.message : "Couldn't load batches");
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [institutionId, filters.q, filters.status, filters.department, filters.academicYear, filters.studyYear, filters.page]);

  useEffect(() => {
    void load();
  }, [load]);
  useEffect(() => {
    rosterApi.academicConfig(institutionId).then(setAcademic).catch(() => setAcademic(null));
  }, [institutionId]);
  useEffect(() => setSearch(filters.q), [filters.q]);
  // Search as you type (debounced).
  useEffect(() => {
    if (search === filters.q) return;
    const t = setTimeout(() => setFilter({ q: search.trim() || null }), 350);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  const s = data?.summary;
  const atLimit = s?.limit != null && s.active >= s.limit;
  const openCreate = () => {
    setEditing(null);
    setFormOpen(true);
  };

  const restore = async (b: BatchDto) => {
    try {
      await rosterApi.restoreBatch(institutionId, b.id);
      toast.success(`${b.name} restored`);
      void load();
    } catch (e) {
      toast.error(e instanceof B2BApiError ? e.message : "Couldn't restore the batch");
    }
  };

  const columns: Column<BatchDto>[] = [
    {
      key: "name",
      header: "Batch",
      cell: (b) => (
        <div className="min-w-0">
          <Link href={`/dashboard/institute/${institutionId}/batches/${b.id}`} className="font-semibold text-foreground hover:text-primary hover:underline">
            {b.name}
          </Link>
          {b.code ? <span className="ml-2 font-mono text-[11.5px] text-muted-foreground">{b.code}</span> : null}
          <p className="mt-0.5 truncate text-[12.5px] text-muted-foreground">{academicLine(b) || "No academic details yet"}</p>
        </div>
      ),
    },
    { key: "year", header: "Year", cell: (b) => <span className="text-[13px] text-muted-foreground">{yearLine(b) || "—"}</span>, hideOnMobile: true },
    {
      key: "students",
      header: "Students",
      align: "right",
      cell: (b) => (
        <span className="tabular-nums">
          {b.memberCount}
          {b.maxStudents ? <span className="text-muted-foreground"> / {b.maxStudents}</span> : null}
        </span>
      ),
    },
    { key: "coordinators", header: "Coordinators", cell: (b) => <span className="text-[13px] text-muted-foreground">{b.coordinators.map((c) => c.name || c.email).join(", ") || "—"}</span>, hideOnMobile: true },
    { key: "status", header: "Status", cell: (b) => <StatusBadge status={b.status} /> },
    {
      key: "actions",
      header: "",
      align: "right",
      cell: (b) => <RowActions batch={b} institutionId={institutionId} canManage={caps.manageBatches} onEdit={() => (setEditing(b), setFormOpen(true))} onArchive={() => setArchiving(b)} onRestore={() => void restore(b)} />,
    },
  ];

  const filterSelect = (label: string, key: "department" | "academicYear" | "studyYear" | "status", options: { value: string; label: string }[], allLabel?: string) => (
    <label className="flex min-w-0 flex-col gap-1 text-[12px] font-medium text-muted-foreground sm:w-44">
      {label}
      <SelectControl
        ariaLabel={label}
        className="h-10"
        value={filters[key]}
        onChange={(v) => setFilter({ [key]: v || null })}
        options={allLabel ? [{ value: "", label: allLabel }, ...options] : options}
      />
    </label>
  );

  return (
    <B2BPage>
      <PageHero
        eyebrow="Batches"
        title="Your"
        accent="batches"
        description="Group students by department, year and section. Schedule interviews and read reports by batch."
        actions={
          <div className="flex flex-wrap gap-2">
            {caps.export ? <ExportButton run={() => rosterApi.exportBatches(institutionId, query)} /> : null}
            {caps.manageBatches ? (
              <Button onClick={openCreate} disabled={atLimit} title={atLimit ? "Your plan's batch limit is reached" : undefined}>
                <Plus className="mr-2 size-4" aria-hidden />
                New batch
              </Button>
            ) : null}
          </div>
        }
        kpis={[
          { label: "Active batches", value: s ? (s.limit != null ? `${s.active} / ${s.limit}` : String(s.active)) : "—", hint: s?.limit != null ? "Plan limit" : "No limit on your plan" },
          { label: "Students in batches", value: s ? String(s.studentsInActiveBatches) : "—", definition: "Distinct students in at least one active batch." },
          { label: "Archived", value: s ? String(s.archived) : "—", hint: "Kept for reports" },
        ]}
      />
      {atLimit && caps.manageBatches ? (
        <p role="status" className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-[13.5px] text-foreground">
          You&apos;re using all {s?.limit} active batches on your plan. Archive a batch you no longer need, or ask InterviewTrix to raise the limit.
        </p>
      ) : null}
      <SectionCard bodyClassName="p-0">
        <Toolbar className="flex-col items-stretch gap-3 border-b border-border p-4 sm:flex-row sm:flex-wrap sm:items-end">
          <label className="flex min-w-0 flex-1 flex-col gap-1 text-[12px] font-medium text-muted-foreground sm:min-w-[220px]">
            Search
            <span className="flex items-center gap-2">
              <Search className="pointer-events-none size-4 shrink-0 text-muted-foreground" aria-hidden />
              <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Name, code, department or section" className={cn(controlClass, "h-10 min-w-0 flex-1")} aria-label="Search batches" />
            </span>
          </label>
          {filterSelect("Status", "status", STATUS_OPTIONS)}
          {filterSelect("Department", "department", (academic?.departments ?? []).map((d) => ({ value: d, label: d })), "All departments")}
          {filterSelect("Year of study", "studyYear", ["1", "2", "3", "4", "5", "6"].map((y) => ({ value: y, label: `Year ${y}` })), "All years")}
        </Toolbar>
        <DataTable
          rows={data?.items ?? []}
          columns={columns}
          rowKey={(b) => b.id}
          loading={loading && !data}
          error={error}
          onRetry={() => void load()}
          caption="Batches"
          page={data ? { index: data.page - 1, total: data.total, size: PAGE_SIZE, onChange: (i) => setFilter({ page: i + 1 }) } : undefined}
          empty={
            <EmptyState
              icon={Layers}
              title={filters.q || filters.department || filters.studyYear || filters.status !== "active" ? "No batches match these filters" : "No batches yet"}
              description={caps.manageBatches ? "Create a batch for each class or section, then add students to it." : "Your placement team hasn't created batches yet."}
              action={caps.manageBatches && !atLimit ? <Button onClick={openCreate}>New batch</Button> : undefined}
            />
          }
        />
      </SectionCard>

      <BatchForm institutionId={institutionId} open={formOpen} onOpenChange={setFormOpen} batch={editing} academic={academic} onSaved={() => void load()} />
      <ConfirmDialog
        open={!!archiving}
        onOpenChange={(o) => !o && setArchiving(null)}
        title={`Archive ${archiving?.name ?? "batch"}?`}
        description="The batch leaves your active list and frees a batch slot. Students stay in the institute, and its reports stay available. You can restore it later if a slot is free."
        confirmLabel="Archive batch"
        onConfirm={async () => {
          if (!archiving) return;
          try {
            await rosterApi.archiveBatch(institutionId, archiving.id);
            toast.success(`${archiving.name} archived`);
            setArchiving(null);
            void load();
          } catch (e) {
            toast.error(e instanceof B2BApiError ? e.message : "Couldn't archive the batch");
          }
        }}
      />
    </B2BPage>
  );
}

function RowActions({ batch, institutionId, canManage, onEdit, onArchive, onRestore }: { batch: BatchDto; institutionId: string; canManage: boolean; onEdit: () => void; onArchive: () => void; onRestore: () => void }) {
  return (
    <div className="flex justify-end gap-1">
      <Button asChild variant="ghost" size="icon" aria-label={`View ${batch.name}`}>
        <Link href={`/dashboard/institute/${institutionId}/batches/${batch.id}`}>
          <Eye className="size-4" aria-hidden />
        </Link>
      </Button>
      {!canManage ? null : (
        <>
      <Button type="button" variant="ghost" size="icon" onClick={onEdit} aria-label={`Edit ${batch.name}`}>
        <Pencil className="size-4" aria-hidden />
      </Button>
      {batch.status === "archived" ? (
        <Button type="button" variant="ghost" size="icon" onClick={onRestore} aria-label={`Restore ${batch.name}`}>
          <ArchiveRestore className="size-4" aria-hidden />
        </Button>
      ) : (
        <Button type="button" variant="ghost" size="icon" onClick={onArchive} aria-label={`Archive ${batch.name}`}>
          <Archive className="size-4" aria-hidden />
        </Button>
      )}
        </>
      )}
    </div>
  );
}
