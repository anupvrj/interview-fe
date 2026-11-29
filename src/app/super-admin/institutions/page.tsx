"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Building2, Plus, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { B2BPage, DataTable, EmptyState, PageHero, SectionCard, StatusBadge, Toolbar, controlClass, type Column } from "@/components/b2b";
import { UsageLink } from "@/components/b2b/super/InstituteUsage";
import { superAdminB2BApi, type InstitutionDto } from "@/lib/b2b/api";
import { cn } from "@/lib/utils";

const STATUS_OPTIONS = [
  { value: "", label: "All statuses" },
  { value: "active", label: "Active" },
  { value: "suspended", label: "Suspended" },
  { value: "archived", label: "Archived" },
];
const MODE_OPTIONS = [
  { value: "", label: "Setup and live" },
  { value: "demo", label: "In setup" },
  { value: "live", label: "Live" },
];

/** Super admin: every institute, its status and how much of its contract it uses. */
export default function SuperAdminInstitutionsPage() {
  const router = useRouter();
  const [rows, setRows] = useState<InstitutionDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [mode, setMode] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setRows(await superAdminB2BApi.list());
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return rows.filter(
      (r) =>
        (!needle || r.name.toLowerCase().includes(needle) || r.slug.includes(needle) || (r.domain ?? "").includes(needle)) &&
        (!status || r.accountStatus === status) &&
        (!mode || r.mode === mode),
    );
  }, [rows, q, status, mode]);

  const totals = useMemo(() => {
    const students = rows.reduce((n, r) => n + (r.usage?.students ?? 0), 0);
    const seats = rows.reduce((n, r) => n + (r.contract.seats ?? 0), 0);
    return {
      live: rows.filter((r) => r.mode === "live" && r.accountStatus === "active").length,
      setup: rows.filter((r) => r.mode === "demo" && r.accountStatus === "active").length,
      suspended: rows.filter((r) => r.accountStatus === "suspended").length,
      students,
      seats,
    };
  }, [rows]);

  const columns: Column<InstitutionDto>[] = [
    {
      key: "name",
      header: "Institute",
      sortValue: (r) => r.name.toLowerCase(),
      cell: (r) => (
        <span className="block min-w-0">
          <span className="block truncate font-semibold text-foreground">{r.name}</span>
          <span className="block truncate text-[12px] text-muted-foreground">{r.domain || r.slug}</span>
        </span>
      ),
    },
    {
      key: "status",
      header: "Status",
      sortValue: (r) => `${r.accountStatus}-${r.mode}`,
      cell: (r) => (
        <span className="flex flex-wrap gap-1">
          {r.accountStatus !== "active" ? <StatusBadge status={r.accountStatus} /> : <StatusBadge status={r.mode === "live" ? "live" : "demo"} label={r.mode === "live" ? "Live" : "In setup"} />}
        </span>
      ),
    },
    {
      key: "seats",
      header: "Seats used",
      align: "right",
      sortValue: (r) => (r.contract.seats ? (r.usage?.students ?? 0) / r.contract.seats : 0),
      cell: (r) => {
        const used = r.usage?.students ?? 0;
        const total = r.contract.seats;
        const over = total > 0 && used > total;
        return (
          <span className={cn("tabular-nums", over && "font-semibold text-destructive")}>
            {used} / {total || "—"}
          </span>
        );
      },
    },
    {
      key: "batches",
      header: "Active batches",
      align: "right",
      sortValue: (r) => r.usage?.activeBatches ?? 0,
      cell: (r) => (
        <span className="tabular-nums">
          {r.usage?.activeBatches ?? 0}
          {r.contract.maxActiveBatches != null ? ` / ${r.contract.maxActiveBatches}` : ""}
        </span>
      ),
    },
    { key: "staff", header: "Staff", align: "right", sortValue: (r) => r.usage?.staff ?? 0, cell: (r) => <span className="tabular-nums">{r.usage?.staff ?? 0}</span> },
    {
      key: "createdAt",
      header: "Added",
      sortValue: (r) => r.createdAt,
      cell: (r) => <span className="whitespace-nowrap text-muted-foreground">{new Date(r.createdAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}</span>,
    },
  ];

  return (
    <B2BPage>
      <PageHero
        eyebrow="Institutes"
        title="Colleges and"
        accent="universities"
        description="Onboard institutes, set what each one can use, and see how much of its contract it uses."
        actions={
          <>
            <Button asChild className="h-11 rounded-xl px-5 shadow-[0_10px_30px_-10px_rgba(115,103,240,.7)]">
              <Link href="/super-admin/institutions/new">
                <Plus className="mr-2 size-4" aria-hidden /> Onboard an institute
              </Link>
            </Button>
            <UsageLink />
          </>
        }
        kpis={[
          { label: "Live", value: String(totals.live), hint: "Active and in use" },
          { label: "In setup", value: String(totals.setup), hint: "Not yet live" },
          { label: "Suspended", value: String(totals.suspended), hint: "Access paused" },
          { label: "Students", value: `${totals.students}`, hint: `of ${totals.seats} seats sold` },
        ]}
      />

      <SectionCard title="All institutes" description={loading ? undefined : `${filtered.length} of ${rows.length} shown`}>
        <Toolbar className="mb-4">
          <label className="relative min-w-0 sm:w-[300px]">
            <span className="sr-only">Search institutes</span>
            <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by name or domain" className={cn(controlClass, "pl-10")} />
          </label>
          <div className="grid grid-cols-2 gap-2 sm:flex">
            <select aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value)} className={cn(controlClass, "sm:w-[160px]")}>
              {STATUS_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
            <select aria-label="Setup or live" value={mode} onChange={(e) => setMode(e.target.value)} className={cn(controlClass, "sm:w-[160px]")}>
              {MODE_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </div>
        </Toolbar>
        <DataTable
          rows={filtered}
          columns={columns}
          rowKey={(r) => r.id}
          loading={loading}
          error={error}
          onRetry={() => void load()}
          caption="Institutes"
          onRowClick={(r) => router.push(`/super-admin/institutions/${r.id}`)}
          empty={
            <EmptyState
              icon={Building2}
              title={rows.length ? "No institutes match these filters" : "No institutes yet"}
              description={rows.length ? "Try a different search or status." : "Onboard the first college to get started."}
              action={
                rows.length ? undefined : (
                  <Button asChild className="h-11 rounded-xl">
                    <Link href="/super-admin/institutions/new">Onboard an institute</Link>
                  </Button>
                )
              }
            />
          }
        />
      </SectionCard>
    </B2BPage>
  );
}
