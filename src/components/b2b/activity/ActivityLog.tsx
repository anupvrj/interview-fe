"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowRight, Download, History, Loader2, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState, ErrorState, SectionCard, SelectControl, SkeletonRows } from "@/components/b2b";
import { instituteApi, type AuditEventDto } from "@/lib/b2b/api";
import { cn } from "@/lib/utils";
import { AREA_LABEL, actorOf, areaOf, changesOf, dayLabel, describe, toCsv, type Area } from "./activity";

const PAGE = 100;
const WHEN = [
  { value: "7", label: "Last 7 days" },
  { value: "30", label: "Last 30 days" },
  { value: "90", label: "Last 90 days" },
  { value: "", label: "Any time" },
];

/** Activity log: who changed what, grouped by day, with before → after values, filters and CSV export. */
export function ActivityLog({ institutionId }: { institutionId: string }) {
  const [rows, setRows] = useState<AuditEventDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [more, setMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [who, setWho] = useState("");
  const [area, setArea] = useState("");
  const [days, setDays] = useState("30");
  const [open, setOpen] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const r = await instituteApi.audit(institutionId, { limit: PAGE });
      setRows(r);
      setMore(r.length === PAGE);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [institutionId]);
  useEffect(() => {
    void load();
  }, [load]);

  const loadOlder = async () => {
    const last = rows[rows.length - 1];
    if (!last) return;
    setLoadingMore(true);
    try {
      const r = await instituteApi.audit(institutionId, { limit: PAGE, before: last.createdAt });
      setRows((x) => [...x, ...r]);
      setMore(r.length === PAGE);
    } finally {
      setLoadingMore(false);
    }
  };

  const people = useMemo(() => [...new Set(rows.map(actorOf))].sort(), [rows]);
  const areas = useMemo(() => [...new Set(rows.map((r) => areaOf(r.action)))], [rows]);
  const shown = useMemo(() => {
    const since = days ? Date.now() - Number(days) * 86_400_000 : 0;
    const needle = q.trim().toLowerCase();
    return rows.filter(
      (r) =>
        (!since || new Date(r.createdAt).getTime() >= since) &&
        (!who || actorOf(r) === who) &&
        (!area || areaOf(r.action) === area) &&
        (!needle || `${describe(r)} ${actorOf(r)} ${r.note ?? ""}`.toLowerCase().includes(needle)),
    );
  }, [rows, q, who, area, days]);
  const groups = useMemo(() => {
    const m = new Map<string, AuditEventDto[]>();
    for (const r of shown) {
      const k = dayLabel(r.createdAt);
      m.set(k, [...(m.get(k) ?? []), r]);
    }
    return [...m.entries()];
  }, [shown]);

  const exportCsv = () => {
    const blob = new Blob([toCsv(shown)], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `activity-log-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (error) return <SectionCard><ErrorState message={error} onRetry={() => void load()} /></SectionCard>;

  return (
    <SectionCard>
      <div className="mb-5 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_180px_180px_170px_auto]">
        <label className="relative block">
          <span className="sr-only">Search changes</span>
          <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search changes…" className="h-11 w-full rounded-xl border border-input bg-background pl-10 pr-3 text-[14px] text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-ring/60" />
        </label>
        <SelectControl ariaLabel="Who" value={who} onChange={setWho} options={[{ value: "", label: "Anyone" }, ...people.map((p) => ({ value: p, label: p }))]} />
        <SelectControl ariaLabel="Area" value={area} onChange={setArea} options={[{ value: "", label: "All areas" }, ...areas.map((a) => ({ value: a, label: AREA_LABEL[a as Area] }))]} />
        <SelectControl ariaLabel="When" value={days} onChange={setDays} options={WHEN} />
        <Button type="button" variant="outline" className="h-11 rounded-xl" onClick={exportCsv} disabled={!shown.length}>
          <Download className="mr-2 size-4" aria-hidden /> Export CSV
        </Button>
      </div>

      {loading ? (
        <SkeletonRows rows={6} />
      ) : !shown.length ? (
        <EmptyState icon={History} title={rows.length ? "Nothing matches these filters" : "No activity yet"} description={rows.length ? "Try a longer time range or clear the filters." : "Changes your team makes will show up here."} />
      ) : (
        <div className="space-y-5">
          {groups.map(([day, list]) => (
            <section key={day} aria-label={day}>
              <div className="mb-2 flex items-center gap-3">
                <h3 className="text-[11.5px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">{day}</h3>
                <span className="h-px flex-1 bg-border" aria-hidden />
              </div>
              <ul className="space-y-1">
                {list.map((e) => {
                  const changes = changesOf(e);
                  const expanded = open === e._id;
                  const who = actorOf(e);
                  return (
                    <li key={e._id} className={cn("rounded-[14px] border px-3.5 py-3 transition-colors", expanded ? "border-border bg-background" : "border-transparent hover:bg-muted/40")}>
                      <div className="flex items-start gap-3">
                        <span className="grid size-9 shrink-0 place-items-center rounded-full bg-gradient-to-br from-violet-500 to-indigo-500 text-[12px] font-semibold text-white" aria-hidden>
                          {who.split(/\s+/).map((p) => p[0]).slice(0, 2).join("").toUpperCase()}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="text-[14px] text-muted-foreground">
                            <span className="font-semibold text-foreground">{who}</span> {describe(e)}
                          </p>
                          <div className="mt-1.5 flex flex-wrap items-center gap-2">
                            <span className="rounded-md bg-muted px-2 py-0.5 text-[11.5px] font-medium text-muted-foreground">{AREA_LABEL[areaOf(e.action)]}</span>
                            {e.note ? <span className="text-[12.5px] text-muted-foreground">“{e.note}”</span> : null}
                            {changes.length ? (
                              <button type="button" onClick={() => setOpen(expanded ? null : e._id)} aria-expanded={expanded} className="text-[12.5px] font-medium text-primary hover:underline">
                                {expanded ? "Hide changes" : `${changes.length} change${changes.length === 1 ? "" : "s"}`}
                              </button>
                            ) : null}
                          </div>
                          {expanded && changes.length ? (
                            <dl className="mt-2.5 space-y-1.5 rounded-xl border border-border bg-card px-3 py-2.5">
                              {changes.map((c) => (
                                <div key={c.field} className="grid grid-cols-[minmax(0,140px)_minmax(0,1fr)] items-center gap-2 text-[12.5px]">
                                  <dt className="truncate text-muted-foreground">{c.field}</dt>
                                  <dd className="flex min-w-0 flex-wrap items-center gap-1.5">
                                    <span className="rounded bg-red-500/12 px-1.5 py-0.5 font-mono text-red-700 line-through dark:text-red-300">{c.from}</span>
                                    <ArrowRight className="size-3.5 text-muted-foreground" aria-label="changed to" />
                                    <span className="rounded bg-emerald-500/12 px-1.5 py-0.5 font-mono text-emerald-700 dark:text-emerald-300">{c.to}</span>
                                  </dd>
                                </div>
                              ))}
                            </dl>
                          ) : null}
                        </div>
                        <time dateTime={e.createdAt} className="shrink-0 whitespace-nowrap text-[12.5px] text-muted-foreground">
                          {new Date(e.createdAt).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })}
                        </time>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
          {more ? (
            <div className="flex justify-center">
              <Button type="button" variant="ghost" className="h-10 rounded-xl" onClick={() => void loadOlder()} disabled={loadingMore}>
                {loadingMore ? <Loader2 className="mr-2 size-4 animate-spin" aria-hidden /> : null} Load older activity
              </Button>
            </div>
          ) : null}
        </div>
      )}
    </SectionCard>
  );
}
