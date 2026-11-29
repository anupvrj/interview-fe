"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams, usePathname, useRouter, useSearchParams } from "next/navigation";
import { MoreHorizontal, RefreshCw, Search, UserPlus, Users, XCircle } from "lucide-react";
import * as Dropdown from "@radix-ui/react-dropdown-menu";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { B2BPage, ConfirmDialog, DataTable, EmptyState, ExportButton, PageHero, PageTabPanel, PageTabs, SectionCard, StatusBadge, Toolbar, controlClass, usePageTab, type Column } from "@/components/b2b";
import { AddStudents } from "@/components/b2b/AddStudents";
import { useActiveRole } from "@/components/roles/ActiveRoleProvider";
import { B2BApiError, membersApi, rosterApi, type BatchDto, type InvitationDto, type StudentListDto, type StudentRow } from "@/lib/b2b/api";
import { instituteCaps } from "@/lib/b2b/caps";
import { useDashboardDarkClass } from "@/lib/dashboard-portal";
import { cn } from "@/lib/utils";

const PAGE_SIZE = 25;
const TABS = ["students", "invitations"] as const;
const fmtDate = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "—");

/** Students: the institute roster, invitations, adding students and CSV export. */
export default function InstituteStudentsPage() {
  const { institutionId } = useParams() as { institutionId: string };
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const caps = instituteCaps(useActiveRole()?.profile);
  const [tab, setTab] = usePageTab(TABS, "students");

  const filters = useMemo(
    () => ({
      q: params.get("q") ?? "",
      status: params.get("status") ?? "active",
      batchId: params.get("batch") ?? "",
      department: params.get("department") ?? "",
      noBatch: params.get("noBatch") === "1",
      sort: params.get("sort") ?? "name",
      page: Number(params.get("page") ?? 1) || 1,
    }),
    [params],
  );
  const setFilter = (patch: Record<string, string | number | null>) => {
    const next = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(patch)) {
      if (v === null || v === "" || (k === "status" && v === "active") || (k === "sort" && v === "name") || (k === "page" && v === 1)) next.delete(k);
      else next.set(k, String(v));
    }
    if (!("page" in patch)) next.delete("page");
    const qs = next.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  };
  const query = { q: filters.q, status: filters.status, batchId: filters.batchId, department: filters.department, noBatch: filters.noBatch ? "1" : undefined, sort: filters.sort };

  const [data, setData] = useState<StudentListDto | null>(null);
  const [batches, setBatches] = useState<BatchDto[]>([]);
  const [departments, setDepartments] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState(filters.q);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [addOpen, setAddOpen] = useState(false);
  const [moving, setMoving] = useState<StudentRow | null>(null);
  const [bulkBatch, setBulkBatch] = useState(false);
  const [removing, setRemoving] = useState<StudentRow | null>(null);
  const [reissued, setReissued] = useState<{ email: string; password: string } | null>(null);
  const [invitesVersion, setInvitesVersion] = useState(0);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setData(await rosterApi.students(institutionId, { ...query, page: filters.page, pageSize: PAGE_SIZE }));
    } catch (e) {
      setError(e instanceof B2BApiError ? e.message : "Couldn't load students");
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [institutionId, filters.q, filters.status, filters.batchId, filters.department, filters.noBatch, filters.sort, filters.page]);

  const loadBatches = useCallback(() => {
    rosterApi
      .batches(institutionId, { status: "active", pageSize: 100, sort: "name" })
      .then((r) => setBatches(r.items))
      .catch(() => setBatches([]));
  }, [institutionId]);

  useEffect(() => {
    void load();
  }, [load]);
  useEffect(() => {
    loadBatches();
    rosterApi.academicConfig(institutionId).then((c) => setDepartments(c.departments)).catch(() => undefined);
  }, [institutionId, loadBatches]);
  useEffect(() => setSearch(filters.q), [filters.q]);
  useEffect(() => {
    if (search === filters.q) return;
    const t = setTimeout(() => setFilter({ q: search.trim() || null }), 350);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);
  useEffect(() => setSelected(new Set()), [data]);

  const refresh = () => {
    void load();
    loadBatches();
    setInvitesVersion((v) => v + 1);
  };

  const setStatus = async (s: StudentRow, status: "active" | "suspended") => {
    try {
      await rosterApi.updateStudent(institutionId, s.clerkId, { status });
      toast.success(status === "suspended" ? `${s.name || s.email} suspended` : `${s.name || s.email} restored`);
      void load();
    } catch (e) {
      toast.error(e instanceof B2BApiError ? e.message : "Couldn't update the student");
    }
  };

  const sum = data?.summary;
  const columns: Column<StudentRow>[] = [
    {
      key: "name",
      header: "Student",
      cell: (s) => (
        <div className="min-w-0">
          <Link href={`/dashboard/institute/${institutionId}/candidates/${encodeURIComponent(s.clerkId)}`} className="font-semibold text-foreground hover:text-primary hover:underline">
            {s.name || s.email}
          </Link>
          <p className="truncate text-[12.5px] text-muted-foreground">{s.email}</p>
          {s.mustChangePassword ? <p className="text-[11.5px] text-amber-800 dark:text-amber-300">Hasn&apos;t signed in yet (temporary password)</p> : null}
        </div>
      ),
    },
    {
      key: "batches",
      header: "Batches",
      cell: (s) => (s.batches.length ? <span className="text-[13px]">{s.batches.map((b) => b.name).join(", ")}</span> : <span className="text-[13px] text-muted-foreground">No batch</span>),
    },
    { key: "interviews", header: "Interviews done", align: "right", cell: (s) => <span className="tabular-nums">{s.interviewsCompleted}</span> },
    { key: "last", header: "Last interview", cell: (s) => <span className="text-[13px] text-muted-foreground">{fmtDate(s.lastInterviewAt)}</span>, hideOnMobile: true },
    { key: "joined", header: "Joined", cell: (s) => <span className="text-[13px] text-muted-foreground">{fmtDate(s.joinedAt)}</span>, hideOnMobile: true },
    { key: "status", header: "Status", cell: (s) => <StatusBadge status={s.status} /> },
    {
      key: "actions",
      header: "",
      align: "right",
      cell: (s) =>
        caps.manageStudents ? (
          <StudentMenu
            student={s}
            onMove={() => setMoving(s)}
            onSuspend={() => void setStatus(s, "suspended")}
            onRestore={() => void setStatus(s, "active")}
            onRemove={() => setRemoving(s)}
            onReissue={async () => {
              try {
                const r = await membersApi.reissueTemporaryPassword(institutionId, s.clerkId);
                setReissued({ email: r.email, password: r.temporaryPassword });
              } catch (e) {
                toast.error(e instanceof B2BApiError ? e.message : "Couldn't create a new temporary password");
              }
            }}
          />
        ) : null,
    },
  ];

  const select = (label: string, value: string, onChange: (v: string) => void, options: { value: string; label: string }[], allLabel?: string) => (
    <label className="flex min-w-0 flex-col gap-1 text-[12px] font-medium text-muted-foreground sm:w-44">
      {label}
      <select className={cn(controlClass, "h-10")} value={value} onChange={(e) => onChange(e.target.value)}>
        {allLabel !== undefined ? <option value="">{allLabel}</option> : null}
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );

  return (
    <B2BPage>
      <PageHero
        eyebrow="Students"
        title="Your"
        accent="students"
        description="Invite students, organise them into batches, and see who's practising."
        actions={
          <div className="flex flex-wrap gap-2">
            {caps.export && tab === "students" ? <ExportButton run={() => rosterApi.exportStudents(institutionId, query)} /> : null}
            {caps.manageStudents ? (
              <Button onClick={() => setAddOpen(true)}>
                <UserPlus className="mr-2 size-4" aria-hidden />
                Add students
              </Button>
            ) : null}
          </div>
        }
        kpis={[
          { label: "Seats used", value: sum ? `${sum.seats.used} / ${sum.seats.seats}` : "—", hint: sum ? `${sum.seats.left} free` : undefined, definition: "Active and suspended students use a seat. Pending invitations hold one too." },
          { label: "Pending invitations", value: sum ? String(sum.pendingInvites) : "—", hint: "Not accepted yet" },
          { label: "Suspended", value: sum ? String(sum.suspended) : "—", hint: "Can't use the institute workspace" },
        ]}
      />
      <PageTabs
        tabs={[
          { key: "students", label: "Students", count: sum?.active },
          { key: "invitations", label: "Invitations", count: sum?.pendingInvites },
        ]}
        value={tab}
        onChange={setTab}
        label="Students sections"
        idBase="students-sections"
      />

      <PageTabPanel idBase="students-sections" tabKey={tab} className="space-y-5 lg:space-y-6">
      {tab === "students" ? (
          <SectionCard bodyClassName="p-0">
            <Toolbar className="flex-col items-stretch gap-3 border-b border-border p-4 sm:flex-row sm:flex-wrap sm:items-end">
              <label className="flex min-w-0 flex-1 flex-col gap-1 text-[12px] font-medium text-muted-foreground sm:min-w-[220px]">
                Search
                <span className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
                  <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Name or email" aria-label="Search students" className={cn(controlClass, "h-10 pl-9")} />
                </span>
              </label>
              {select(
                "Batch",
                filters.noBatch ? "__none" : filters.batchId,
                (v) => setFilter(v === "__none" ? { batch: null, noBatch: "1" } : { batch: v || null, noBatch: null }),
                [...batches.map((b) => ({ value: b.id, label: b.name })), { value: "__none", label: "Not in a batch" }],
                "All batches",
              )}
              {departments.length ? select("Department", filters.department, (v) => setFilter({ department: v || null }), departments.map((d) => ({ value: d, label: d })), "All departments") : null}
              {select("Status", filters.status, (v) => setFilter({ status: v }), [
                { value: "active", label: "Active" },
                { value: "suspended", label: "Suspended" },
                { value: "all", label: "All" },
              ])}
              {select("Sort", filters.sort, (v) => setFilter({ sort: v }), [
                { value: "name", label: "Name" },
                { value: "joined_desc", label: "Newest first" },
                { value: "joined_asc", label: "Oldest first" },
              ])}
            </Toolbar>
            {selected.size && caps.manageStudents ? (
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-primary/5 px-4 py-2.5 text-[13px]">
                <span>
                  <span className="font-semibold">{selected.size}</span> selected
                </span>
                <div className="flex gap-2">
                  <Button size="sm" variant="outline" onClick={() => setSelected(new Set())}>
                    Clear
                  </Button>
                  <Button size="sm" onClick={() => setBulkBatch(true)} disabled={!batches.length}>
                    Add to batch
                  </Button>
                </div>
              </div>
            ) : null}
            <DataTable
              rows={data?.items ?? []}
              columns={columns}
              rowKey={(s) => s.clerkId}
              loading={loading && !data}
              error={error}
              onRetry={() => void load()}
              caption="Students"
              selectable={caps.manageStudents}
              selected={selected}
              onSelectedChange={setSelected}
              page={data ? { index: data.page - 1, total: data.total, size: PAGE_SIZE, onChange: (i) => setFilter({ page: i + 1 }) } : undefined}
              empty={
                <EmptyState
                  icon={Users}
                  title={filters.q || filters.batchId || filters.noBatch || filters.department || filters.status !== "active" ? "No students match these filters" : "No students yet"}
                  description={caps.manageStudents ? "Invite students by email, give them a temporary password, or import a CSV." : "Your placement team hasn't added students yet."}
                  action={caps.manageStudents ? <Button onClick={() => setAddOpen(true)}>Add students</Button> : undefined}
                />
              }
            />
          </SectionCard>
        ) : (
          <Invitations institutionId={institutionId} canManage={caps.manageStudents} version={invitesVersion} onChanged={refresh} batches={batches} />
        )}
      </PageTabPanel>

      <AddStudents institutionId={institutionId} open={addOpen} onOpenChange={setAddOpen} batches={batches} defaultBatchId={filters.batchId || undefined} onDone={refresh} />
      <ChooseBatches
        open={!!moving}
        onOpenChange={(o) => !o && setMoving(null)}
        title={`Batches for ${moving?.name || moving?.email || "student"}`}
        batches={batches}
        initial={moving?.batches.map((b) => b.id) ?? []}
        onSave={async (ids) => {
          if (!moving) return;
          await rosterApi.updateStudent(institutionId, moving.clerkId, { batchIds: ids });
          toast.success("Batches updated");
          setMoving(null);
          refresh();
        }}
      />
      <ChooseBatches
        open={bulkBatch}
        onOpenChange={setBulkBatch}
        single
        title={`Add ${selected.size} ${selected.size === 1 ? "student" : "students"} to a batch`}
        batches={batches}
        initial={[]}
        onSave={async ([batchId]) => {
          if (!batchId) return;
          const res = await rosterApi.addMembers(institutionId, batchId, [...selected]);
          toast.success(`${res.added} added${res.skipped.length ? `, ${res.skipped.length} already there` : ""}`);
          setBulkBatch(false);
          refresh();
        }}
      />
      <Dialog open={!!reissued} onOpenChange={(o) => !o && setReissued(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>New temporary password</DialogTitle>
            <DialogDescription>
              Share it with {reissued?.email} privately. It works for 7 days, and they choose their own at first sign-in. It won&apos;t be shown again.
            </DialogDescription>
          </DialogHeader>
          <p className="rounded-lg bg-muted px-3 py-2 font-mono text-[15px] tracking-wide" aria-label="Temporary password">{reissued?.password}</p>
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={!!removing}
        onOpenChange={(o) => !o && setRemoving(null)}
        destructive
        title={`Remove ${removing?.name || removing?.email || "student"} from the institute?`}
        description="They leave every batch and free a seat. Their own InterviewTrix account, personal plan and history stay with them. You can invite them again later."
        confirmLabel="Remove student"
        onConfirm={async () => {
          if (!removing) return;
          try {
            await rosterApi.removeStudent(institutionId, removing.clerkId);
            toast.success("Student removed");
            setRemoving(null);
            refresh();
          } catch (e) {
            toast.error(e instanceof B2BApiError ? e.message : "Couldn't remove the student");
          }
        }}
      />
    </B2BPage>
  );
}

function StudentMenu({ student, onMove, onSuspend, onRestore, onRemove, onReissue }: { student: StudentRow; onMove: () => void; onSuspend: () => void; onRestore: () => void; onRemove: () => void; onReissue: () => void }) {
  const dark = useDashboardDarkClass();
  const item = "flex cursor-pointer items-center rounded-lg px-2.5 py-2 text-[13.5px] outline-none data-[highlighted]:bg-muted";
  return (
    <Dropdown.Root>
      <Dropdown.Trigger asChild>
        <Button type="button" variant="ghost" size="icon" aria-label={`Actions for ${student.name || student.email}`}>
          <MoreHorizontal className="size-4" aria-hidden />
        </Button>
      </Dropdown.Trigger>
      <Dropdown.Portal>
        <Dropdown.Content align="end" sideOffset={4} className={cn(dark, "z-[200] min-w-[190px] rounded-xl border border-border bg-popover p-1 text-popover-foreground shadow-card")}>
          <Dropdown.Item className={item} onSelect={onMove}>
            Change batches
          </Dropdown.Item>
          {student.status === "suspended" ? (
            <Dropdown.Item className={item} onSelect={onRestore}>
              Restore access
            </Dropdown.Item>
          ) : (
            <Dropdown.Item className={item} onSelect={onSuspend}>
              Suspend
            </Dropdown.Item>
          )}
          {student.mustChangePassword ? (
            <Dropdown.Item className={item} onSelect={onReissue}>
              New temporary password
            </Dropdown.Item>
          ) : null}
          <Dropdown.Item className={cn(item, "text-destructive")} onSelect={onRemove}>
            Remove from institute
          </Dropdown.Item>
        </Dropdown.Content>
      </Dropdown.Portal>
    </Dropdown.Root>
  );
}

/** Pick batches (checkboxes), or one batch with `single`. */
function ChooseBatches({
  open,
  onOpenChange,
  title,
  batches,
  initial,
  single,
  onSave,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  title: string;
  batches: BatchDto[];
  initial: string[];
  single?: boolean;
  onSave: (ids: string[]) => Promise<void>;
}) {
  const [picked, setPicked] = useState<Set<string>>(new Set(initial));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (open) {
      setPicked(new Set(initial));
      setError(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  const toggle = (id: string) =>
    setPicked((p) => {
      if (single) return new Set([id]);
      const n = new Set(p);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      await onSave([...picked]);
    } catch (e) {
      setError(e instanceof B2BApiError ? e.message : "Couldn't save");
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{single ? "Choose a batch." : "Tick every batch this student belongs to."}</DialogDescription>
        </DialogHeader>
        {batches.length ? (
          <ul className="max-h-72 space-y-1 overflow-y-auto" role={single ? "radiogroup" : "group"} aria-label="Batches">
            {batches.map((b) => (
              <li key={b.id}>
                <label className={cn("flex cursor-pointer items-center gap-3 rounded-xl border px-3 py-2.5 text-[13.5px]", picked.has(b.id) ? "border-primary bg-primary/5" : "border-border")}>
                  <input type={single ? "radio" : "checkbox"} name="batch-pick" checked={picked.has(b.id)} onChange={() => toggle(b.id)} className="size-4 accent-primary" />
                  <span className="min-w-0 flex-1 truncate text-foreground">{b.name}</span>
                  <span className="shrink-0 tabular-nums text-[12px] text-muted-foreground">
                    {b.memberCount}
                    {b.maxStudents ? `/${b.maxStudents}` : ""}
                  </span>
                </label>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-[13.5px] text-muted-foreground">No active batches yet. Create one on the Batches page.</p>
        )}
        {error ? (
          <p role="alert" className="text-[13px] text-destructive">
            {error}
          </p>
        ) : null}
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
            Cancel
          </Button>
          <Button onClick={() => void save()} disabled={busy || (single && !picked.size)}>
            Save
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function Invitations({ institutionId, canManage, version, onChanged, batches }: { institutionId: string; canManage: boolean; version: number; onChanged: () => void; batches: BatchDto[] }) {
  const [items, setItems] = useState<InvitationDto[] | null>(null);
  const [status, setStatus] = useState("pending");
  const [error, setError] = useState<string | null>(null);
  const [revoking, setRevoking] = useState<InvitationDto | null>(null);
  const load = useCallback(async () => {
    setError(null);
    try {
      setItems((await membersApi.invitations(institutionId, status)).filter((i) => i.role === "student"));
    } catch (e) {
      setError(e instanceof B2BApiError ? e.message : "Couldn't load invitations");
    }
  }, [institutionId, status]);
  useEffect(() => {
    void load();
  }, [load, version]);
  const batchName = (id: string) => batches.find((b) => b.id === id)?.name ?? "";

  const resend = async (i: InvitationDto) => {
    try {
      await membersApi.resend(institutionId, i.id);
      toast.success(`Invitation sent again to ${i.email}`);
      void load();
    } catch (e) {
      toast.error(e instanceof B2BApiError ? e.message : "Couldn't resend");
    }
  };

  const columns: Column<InvitationDto>[] = [
    { key: "email", header: "Email", cell: (i) => <span className="break-all font-medium text-foreground">{i.email}</span> },
    { key: "batch", header: "Batch", cell: (i) => <span className="text-[13px] text-muted-foreground">{i.batchIds.map(batchName).filter(Boolean).join(", ") || "—"}</span>, hideOnMobile: true },
    { key: "sent", header: "Last sent", cell: (i) => <span className="text-[13px] text-muted-foreground">{fmtDate(i.lastSentAt)}{i.sentCount > 1 ? ` (${i.sentCount}×)` : ""}</span> },
    { key: "expires", header: "Expires", cell: (i) => <span className="text-[13px] text-muted-foreground">{fmtDate(i.expiresAt)}</span>, hideOnMobile: true },
    { key: "status", header: "Status", cell: (i) => <StatusBadge status={i.status} /> },
    {
      key: "actions",
      header: "",
      align: "right",
      cell: (i) =>
        canManage && (i.status === "pending" || i.status === "expired") ? (
          <div className="flex justify-end gap-1">
            <Button variant="ghost" size="icon" aria-label={`Resend to ${i.email}`} onClick={() => void resend(i)}>
              <RefreshCw className="size-4" aria-hidden />
            </Button>
            <Button variant="ghost" size="icon" aria-label={`Cancel invitation for ${i.email}`} onClick={() => setRevoking(i)}>
              <XCircle className="size-4" aria-hidden />
            </Button>
          </div>
        ) : null,
    },
  ];

  return (
    <SectionCard bodyClassName="p-0">
      <Toolbar className="border-b border-border p-4">
        <label className="flex flex-col gap-1 text-[12px] font-medium text-muted-foreground sm:w-48">
          Show
          <select className={cn(controlClass, "h-10")} value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="pending">Pending</option>
            <option value="expired">Expired</option>
            <option value="accepted">Accepted</option>
            <option value="revoked">Cancelled</option>
          </select>
        </label>
      </Toolbar>
      <DataTable
        rows={items ?? []}
        columns={columns}
        rowKey={(i) => i.id}
        loading={!items && !error}
        error={error}
        onRetry={() => void load()}
        caption="Invitations"
        pageSize={25}
        empty={<EmptyState title={`No ${status === "revoked" ? "cancelled" : status} invitations`} description="Invitations you send appear here until they're accepted." />}
      />
      <ConfirmDialog
        open={!!revoking}
        onOpenChange={(o) => !o && setRevoking(null)}
        title={`Cancel the invitation for ${revoking?.email ?? ""}?`}
        description="The link stops working and the seat it held is freed. You can invite them again later."
        confirmLabel="Cancel invitation"
        onConfirm={async () => {
          if (!revoking) return;
          try {
            await membersApi.revoke(institutionId, revoking.id);
            toast.success("Invitation cancelled");
            setRevoking(null);
            void load();
            onChanged();
          } catch (e) {
            toast.error(e instanceof B2BApiError ? e.message : "Couldn't cancel");
          }
        }}
      />
    </SectionCard>
  );
}
