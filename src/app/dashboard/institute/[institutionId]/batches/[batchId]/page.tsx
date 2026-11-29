"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { Archive, ArchiveRestore, BarChart3, CalendarClock, Pencil, Search, UserMinus, UserPlus, Users } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { B2BPage, ConfirmDialog, DataTable, EmptyState, ErrorState, ExportButton, PageHero, PageTabPanel, PageTabs, SectionCard, Skeleton, StatusBadge, controlClass, usePageTab, type Column } from "@/components/b2b";
import { AddStudents } from "@/components/b2b/AddStudents";
import { BatchForm } from "@/components/b2b/BatchForm";
import { useActiveRole } from "@/components/roles/ActiveRoleProvider";
import { B2BApiError, rosterApi, type AcademicConfig, type BatchDto, type StudentRow } from "@/lib/b2b/api";
import { instituteCaps } from "@/lib/b2b/caps";
import { cn } from "@/lib/utils";

const TABS = ["students", "details"] as const;
const fmt = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "—");

/** One batch: its students (add, remove, export) and its academic details. */
export default function BatchDetailPage() {
  const { institutionId, batchId } = useParams() as { institutionId: string; batchId: string };
  const caps = instituteCaps(useActiveRole()?.profile);
  const [tab, setTab] = usePageTab(TABS, "students");
  const [batch, setBatch] = useState<BatchDto | null>(null);
  const [academic, setAcademic] = useState<AcademicConfig | null>(null);
  const [error, setError] = useState<{ message: string; status?: number } | null>(null);
  const [students, setStudents] = useState<StudentRow[] | null>(null);
  const [studentsError, setStudentsError] = useState<string | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [pickOpen, setPickOpen] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [removing, setRemoving] = useState<StudentRow | null>(null);
  const [archiveOpen, setArchiveOpen] = useState(false);
  const base = `/dashboard/institute/${institutionId}`;

  const loadBatch = useCallback(async () => {
    setError(null);
    try {
      setBatch(await rosterApi.batch(institutionId, batchId));
    } catch (e) {
      const b = e instanceof B2BApiError ? e : null;
      setError({ message: b?.message ?? "Couldn't load the batch", status: b?.status });
    }
  }, [institutionId, batchId]);

  const loadStudents = useCallback(async () => {
    setStudentsError(null);
    try {
      setStudents((await rosterApi.students(institutionId, { batchId, status: "all", pageSize: 100 })).items);
    } catch (e) {
      setStudentsError(e instanceof B2BApiError ? e.message : "Couldn't load students");
    }
  }, [institutionId, batchId]);

  useEffect(() => {
    void loadBatch();
    void loadStudents();
    rosterApi.academicConfig(institutionId).then(setAcademic).catch(() => setAcademic(null));
  }, [institutionId, loadBatch, loadStudents]);

  const reload = () => {
    void loadBatch();
    void loadStudents();
  };

  if (error) {
    return (
      <B2BPage breadcrumb={[{ label: "Batches", href: `${base}/batches` }, { label: "Batch" }]}>
        <SectionCard>
          {error.status === 404 ? (
            <EmptyState title="This batch doesn't exist" description="It may have been deleted, or it belongs to another institute." action={<Button asChild><Link href={`${base}/batches`}>Back to batches</Link></Button>} />
          ) : (
            <ErrorState message={error.message} onRetry={() => void loadBatch()} />
          )}
        </SectionCard>
      </B2BPage>
    );
  }
  if (!batch) {
    return (
      <B2BPage breadcrumb={[{ label: "Batches", href: `${base}/batches` }, { label: "…" }]}>
        <Skeleton className="h-40 w-full rounded-2xl" />
        <Skeleton className="h-64 w-full rounded-2xl" />
      </B2BPage>
    );
  }

  const archived = batch.status === "archived";
  const full = batch.maxStudents != null && batch.memberCount >= batch.maxStudents;
  const academicBits = [batch.degree, batch.department, batch.specialisation, batch.section && `Section ${batch.section}`].filter(Boolean).join(" · ");

  const columns: Column<StudentRow>[] = [
    {
      key: "name",
      header: "Student",
      cell: (s) => (
        <div className="min-w-0">
          <Link href={`${base}/candidates/${encodeURIComponent(s.clerkId)}`} className="font-semibold text-foreground hover:text-primary hover:underline">
            {s.name || s.email}
          </Link>
          <p className="truncate text-[12.5px] text-muted-foreground">{s.email}</p>
        </div>
      ),
    },
    { key: "interviews", header: "Interviews done", align: "right", cell: (s) => <span className="tabular-nums">{s.interviewsCompleted}</span>, sortValue: (s) => s.interviewsCompleted },
    { key: "last", header: "Last interview", cell: (s) => <span className="text-[13px] text-muted-foreground">{fmt(s.lastInterviewAt)}</span>, hideOnMobile: true, sortValue: (s) => s.lastInterviewAt ?? "" },
    { key: "resumes", header: "Resumes", align: "right", cell: (s) => <span className="tabular-nums">{s.resumes}</span>, hideOnMobile: true },
    { key: "status", header: "Status", cell: (s) => <StatusBadge status={s.status} /> },
    {
      key: "actions",
      header: "",
      align: "right",
      cell: (s) =>
        caps.manageBatches ? (
          <Button variant="ghost" size="icon" aria-label={`Remove ${s.name || s.email} from this batch`} onClick={() => setRemoving(s)}>
            <UserMinus className="size-4" aria-hidden />
          </Button>
        ) : null,
    },
  ];

  return (
    <B2BPage breadcrumb={[{ label: "Batches", href: `${base}/batches` }, { label: batch.name }]}>
      <PageHero
        eyebrow={batch.code ? `Batch · ${batch.code}` : "Batch"}
        title={batch.name}
        description={
          <>
            {academicBits || "No academic details yet."}
            {archived ? <span className="ml-2 align-middle"><StatusBadge status="archived" /></span> : null}
          </>
        }
        actions={
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline">
              <Link href={`${base}/batches/${batchId}/rounds`}>
                <CalendarClock className="mr-2 size-4" aria-hidden />
                Interviews
              </Link>
            </Button>
            <Button asChild variant="outline">
              <Link href={`${base}/batches/${batchId}/report`}>
                <BarChart3 className="mr-2 size-4" aria-hidden />
                Batch analytics
              </Link>
            </Button>
            {caps.export ? <ExportButton label="Export students" run={() => rosterApi.exportBatchRoster(institutionId, batchId)} /> : null}
            {caps.manageBatches && !archived ? (
              <Button onClick={() => setPickOpen(true)} disabled={full} title={full ? "This batch is full" : undefined}>
                <UserPlus className="mr-2 size-4" aria-hidden />
                Add students
              </Button>
            ) : null}
          </div>
        }
        kpis={[
          { label: "Students", value: batch.maxStudents ? `${batch.memberCount} / ${batch.maxStudents}` : String(batch.memberCount), hint: batch.maxStudents ? (full ? "Full" : `${batch.maxStudents - batch.memberCount} places left`) : "No capacity limit" },
          { label: "Academic year", value: batch.academicYear ?? "—", hint: [batch.studyYear && `Year ${batch.studyYear}`, batch.semester && `Semester ${batch.semester}`].filter(Boolean).join(" · ") || undefined },
          { label: "Graduating", value: batch.graduationYear ? String(batch.graduationYear) : "—" },
        ]}
      />
      {archived ? (
        <p role="status" className="rounded-xl border border-border bg-muted/40 px-4 py-3 text-[13.5px] text-muted-foreground">
          This batch is archived. Its reports stay available; restore it to add students or schedule interviews.
        </p>
      ) : null}
      <PageTabs tabs={[{ key: "students", label: "Students", count: batch.memberCount }, { key: "details", label: "Details" }]} value={tab} onChange={setTab} label="Batch sections" idBase="batch-sections" />

      <PageTabPanel idBase="batch-sections" tabKey={tab} className="space-y-5 lg:space-y-6">
      {tab === "students" ? (
          <SectionCard bodyClassName="p-0">
            <DataTable
              rows={students ?? []}
              columns={columns}
              rowKey={(s) => s.clerkId}
              loading={!students && !studentsError}
              error={studentsError}
              onRetry={() => void loadStudents()}
              caption={`Students in ${batch.name}`}
              pageSize={25}
              empty={
                <EmptyState
                  icon={Users}
                  title="No students in this batch yet"
                  description={caps.manageBatches ? "Add students who are already in your institute, or invite new ones straight into this batch." : undefined}
                  action={
                    caps.manageBatches && !archived ? (
                      <div className="flex flex-wrap justify-center gap-2">
                        <Button onClick={() => setPickOpen(true)}>Add existing students</Button>
                        <Button variant="outline" onClick={() => setInviteOpen(true)}>
                          Invite new students
                        </Button>
                      </div>
                    ) : undefined
                  }
                />
              }
            />
          </SectionCard>
        ) : (
          <SectionCard
            title="Batch details"
            actions={
              caps.manageBatches ? (
                <div className="flex flex-wrap gap-2">
                  <Button variant="outline" onClick={() => setEditOpen(true)}>
                    <Pencil className="mr-2 size-4" aria-hidden />
                    Edit
                  </Button>
                  {archived ? (
                    <Button
                      variant="outline"
                      onClick={async () => {
                        try {
                          await rosterApi.restoreBatch(institutionId, batchId);
                          toast.success("Batch restored");
                          reload();
                        } catch (e) {
                          toast.error(e instanceof B2BApiError ? e.message : "Couldn't restore the batch");
                        }
                      }}
                    >
                      <ArchiveRestore className="mr-2 size-4" aria-hidden />
                      Restore
                    </Button>
                  ) : (
                    <Button variant="outline" onClick={() => setArchiveOpen(true)}>
                      <Archive className="mr-2 size-4" aria-hidden />
                      Archive
                    </Button>
                  )}
                </div>
              ) : undefined
            }
          >
            <dl className="grid gap-x-8 gap-y-4 text-[13.5px] sm:grid-cols-2 lg:grid-cols-3">
              {(
                [
                  ["Code", batch.code],
                  ["Department / branch", batch.department],
                  ["Degree / programme", batch.degree],
                  ["Specialisation", batch.specialisation],
                  ["Section", batch.section],
                  ["Academic year", batch.academicYear],
                  ["Year of study", batch.studyYear ? `Year ${batch.studyYear}` : null],
                  ["Semester", batch.semester ? `Semester ${batch.semester}` : null],
                  ["Graduation year", batch.graduationYear],
                  ["Capacity", batch.maxStudents ?? "No limit"],
                  ["Dates", batch.startDate || batch.endDate ? `${fmt(batch.startDate)} – ${fmt(batch.endDate)}` : null],
                  ["Coordinators", batch.coordinators.map((c) => c.name || c.email).join(", ") || null],
                ] as const
              ).map(([k, v]) => (
                <div key={k}>
                  <dt className="text-[12px] font-medium uppercase tracking-wide text-muted-foreground">{k}</dt>
                  <dd className="mt-0.5 text-foreground">{v === null || v === undefined || v === "" ? "—" : String(v)}</dd>
                </div>
              ))}
              {batch.notes ? (
                <div className="sm:col-span-2 lg:col-span-3">
                  <dt className="text-[12px] font-medium uppercase tracking-wide text-muted-foreground">Notes</dt>
                  <dd className="mt-0.5 whitespace-pre-wrap text-foreground">{batch.notes}</dd>
                </div>
              ) : null}
            </dl>
          </SectionCard>
        )}
      </PageTabPanel>

      <BatchForm institutionId={institutionId} open={editOpen} onOpenChange={setEditOpen} batch={batch} academic={academic} onSaved={(b) => setBatch(b)} />
      <PickStudents
        open={pickOpen}
        onOpenChange={setPickOpen}
        institutionId={institutionId}
        batch={batch}
        memberKey={(students ?? []).map((s) => s.clerkId).join(",")}
        onInviteInstead={() => {
          setPickOpen(false);
          setInviteOpen(true);
        }}
        onAdded={reload}
      />
      <AddStudents institutionId={institutionId} open={inviteOpen} onOpenChange={setInviteOpen} batches={[batch]} defaultBatchId={batch.id} onDone={reload} />
      <ConfirmDialog
        open={!!removing}
        onOpenChange={(o) => !o && setRemoving(null)}
        title={`Remove ${removing?.name || removing?.email || "student"} from ${batch.name}?`}
        description="They stay in your institute and keep their history; they just leave this batch."
        confirmLabel="Remove from batch"
        onConfirm={async () => {
          if (!removing) return;
          try {
            await rosterApi.removeMember(institutionId, batchId, removing.clerkId);
            toast.success("Removed from the batch");
            setRemoving(null);
            reload();
          } catch (e) {
            toast.error(e instanceof B2BApiError ? e.message : "Couldn't remove");
          }
        }}
      />
      <ConfirmDialog
        open={archiveOpen}
        onOpenChange={setArchiveOpen}
        title={`Archive ${batch.name}?`}
        description="It leaves your active list and frees a batch slot. Students stay in the institute and its reports stay available."
        confirmLabel="Archive batch"
        onConfirm={async () => {
          try {
            await rosterApi.archiveBatch(institutionId, batchId);
            toast.success("Batch archived");
            setArchiveOpen(false);
            reload();
          } catch (e) {
            toast.error(e instanceof B2BApiError ? e.message : "Couldn't archive");
          }
        }}
      />
    </B2BPage>
  );
}

/** Search the institute's students and add the ticked ones to this batch. */
function PickStudents({
  open,
  onOpenChange,
  institutionId,
  batch,
  memberKey,
  onInviteInstead,
  onAdded,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  institutionId: string;
  batch: BatchDto;
  /** Current members' ids, comma-separated (a stable value for the effect below). */
  memberKey: string;
  onInviteInstead: () => void;
  onAdded: () => void;
}) {
  const [q, setQ] = useState("");
  const [onlyNoBatch, setOnlyNoBatch] = useState(false);
  const [rows, setRows] = useState<StudentRow[] | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const left = batch.maxStudents != null ? batch.maxStudents - batch.memberCount : null;

  useEffect(() => {
    if (!open) return;
    setPicked(new Set());
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => {
      rosterApi
        .students(institutionId, { q, noBatch: onlyNoBatch ? "1" : undefined, pageSize: 50 })
        .then((r) => {
          const members = new Set(memberKey.split(","));
          setRows(r.items.filter((s) => !members.has(s.clerkId)));
        })
        .catch(() => setRows([]));
    }, 250);
    return () => clearTimeout(t);
  }, [open, q, onlyNoBatch, institutionId, memberKey]);

  const toggle = (id: string) =>
    setPicked((p) => {
      const n = new Set(p);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const over = left !== null && picked.size > left;

  const add = async () => {
    setBusy(true);
    try {
      const res = await rosterApi.addMembers(institutionId, batch.id, [...picked]);
      toast.success(`${res.added} ${res.added === 1 ? "student" : "students"} added to ${batch.name}`);
      onOpenChange(false);
      onAdded();
    } catch (e) {
      toast.error(e instanceof B2BApiError ? e.message : "Couldn't add students");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Add students to {batch.name}</DialogTitle>
          <DialogDescription>
            Students already in your institute. {left !== null ? `${left} places left.` : ""}{" "}
            <button type="button" className="font-medium text-primary underline-offset-2 hover:underline" onClick={onInviteInstead}>
              Invite new students instead
            </button>
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <span className="relative block">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by name or email" aria-label="Search students" className={cn(controlClass, "h-10 pl-9")} />
          </span>
          <label className="flex items-center gap-2 text-[13px] text-muted-foreground">
            <input type="checkbox" checked={onlyNoBatch} onChange={(e) => setOnlyNoBatch(e.target.checked)} className="size-4 accent-primary" />
            Only students not in any batch
          </label>
          <ul className="max-h-72 space-y-1 overflow-y-auto" aria-label="Students">
            {!rows ? (
              <li className="py-6 text-center text-[13px] text-muted-foreground">Loading…</li>
            ) : rows.length ? (
              rows.map((s) => (
                <li key={s.clerkId}>
                  <label className={cn("flex cursor-pointer items-center gap-3 rounded-xl border px-3 py-2.5", picked.has(s.clerkId) ? "border-primary bg-primary/5" : "border-border")}>
                    <input type="checkbox" checked={picked.has(s.clerkId)} onChange={() => toggle(s.clerkId)} className="size-4 accent-primary" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13.5px] font-medium text-foreground">{s.name || s.email}</span>
                      <span className="block truncate text-[12px] text-muted-foreground">
                        {s.email}
                        {s.batches.length ? ` · ${s.batches.map((b) => b.name).join(", ")}` : ""}
                      </span>
                    </span>
                  </label>
                </li>
              ))
            ) : (
              <li className="py-6 text-center text-[13px] text-muted-foreground">No other students match.</li>
            )}
          </ul>
          {over ? (
            <p role="alert" className="text-[13px] text-destructive">
              Only {left} places are left in this batch.
            </p>
          ) : null}
        </div>
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
            Cancel
          </Button>
          <Button onClick={() => void add()} disabled={busy || !picked.size || over}>
            Add {picked.size || ""} {picked.size === 1 ? "student" : "students"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
