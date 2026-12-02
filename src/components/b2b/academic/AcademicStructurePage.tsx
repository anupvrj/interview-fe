"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Building2, CalendarRange, Download, FileDown, GraduationCap, Info, Layers, Loader2, Plus, Search, Sparkles, Upload } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  B2BPage,
  BlockedState,
  ConfirmDialog,
  DataTable,
  EmptyState,
  PageHero,
  PageTabPanel,
  PageTabs,
  SectionCard,
  SelectControl,
  StatusBadge,
  Toolbar,
  controlClass,
  type Column,
} from "@/components/b2b";
import { useActiveRole } from "@/components/roles/ActiveRoleProvider";
import { B2BApiError, academicApi, type AcademicItem, type AcademicLevel, type AcademicListDto } from "@/lib/b2b/api";
import { instituteCaps } from "@/lib/b2b/caps";
import { cn } from "@/lib/utils";
import { AcademicItemSheet } from "./AcademicItemSheet";
import { ImportCsvDialog } from "./ImportCsvDialog";
import { RowMenu } from "./RowMenu";
import { downloadCsvRows } from "./download";
import { LEVELS, LEVEL_ORDER, NO_PARENT, canDelete, filterItems, inUse, isLevel, plural, relativeTime, shortDate, suggestCode, type ItemFilters } from "./model";

const STATUS_OPTIONS = [
  { value: "active", label: "Active" },
  { value: "archived", label: "Archived" },
  { value: "all", label: "All" },
];
const num = (n: number) => n.toLocaleString("en-IN");
const EMPTY_FILTERS: ItemFilters = { q: "", parentId: "", status: "active" };

/** Academic structure: the institute's degrees, departments, specialisations, sections and academic years. */
export function AcademicStructurePage({ institutionId }: { institutionId: string }) {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const caps = instituteCaps(useActiveRole()?.profile);
  const canManage = caps.manageBatches;

  const rawLevel = params.get("level");
  const level: AcademicLevel = isLevel(rawLevel) ? rawLevel : "degrees";
  const meta = LEVELS[level];
  const parentMeta = meta.parent ? LEVELS[meta.parent] : null;
  const setLevel = (l: AcademicLevel) => {
    const next = new URLSearchParams(params.toString());
    next.set("level", l);
    router.replace(`${pathname}?${next.toString()}`, { scroll: false });
  };

  const [data, setData] = useState<AcademicListDto | null>(null);
  const [error, setError] = useState<B2BApiError | null>(null);
  const [loading, setLoading] = useState(true);
  const [filters, setFilters] = useState<ItemFilters>(EMPTY_FILTERS);
  const [sheet, setSheet] = useState<{ open: boolean; item: AcademicItem | null }>({ open: false, item: null });
  const [importOpen, setImportOpen] = useState(false);
  const [archiving, setArchiving] = useState<AcademicItem | null>(null);
  const [deleting, setDeleting] = useState<AcademicItem | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      setData(await academicApi.list(institutionId));
    } catch (e) {
      setError(e instanceof B2BApiError ? e : new B2BApiError("Couldn't load the academic structure"));
    } finally {
      setLoading(false);
    }
  }, [institutionId]);
  useEffect(() => {
    void load();
  }, [load]);
  // Parent filter belongs to one level; reset it when the tab changes.
  useEffect(() => setFilters((f) => ({ ...f, parentId: "" })), [level]);

  const items = useMemo(() => data?.items ?? [], [data]);
  const byId = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);
  const levelItems = useMemo(() => items.filter((i) => i.level === level), [items, level]);
  const rows = useMemo(() => filterItems(items, level, filters), [items, level, filters]);
  const counts = data?.counts;
  const activeOf = (l: AcademicLevel) => counts?.[l]?.active ?? items.filter((i) => i.level === l && i.status === "active").length;
  const archivedOf = (l: AcademicLevel) => counts?.[l]?.archived ?? items.filter((i) => i.level === l && i.status === "archived").length;

  const childLine = (it: AcademicItem) => {
    if (it.status === "archived") return `Archived ${shortDate(it.updatedAt)}`;
    if (level === "degrees") {
      const n = items.filter((x) => x.level === "departments" && x.parentId === it.id).length;
      return n ? plural(n, LEVELS.departments) : "No departments yet";
    }
    if (level === "departments") {
      const s = items.filter((x) => x.level === "specialisations" && x.parentId === it.id).length;
      const sec = items.filter((x) => x.level === "sections" && x.parentId === it.id).length;
      return [s ? plural(s, LEVELS.specialisations) : null, sec ? plural(sec, LEVELS.sections) : null].filter(Boolean).join(" · ") || "No specialisations yet";
    }
    return it.notes ? it.notes : null;
  };

  const restore = async (it: AcademicItem) => {
    try {
      await academicApi.restore(institutionId, it.id);
      toast.success(`${it.name} restored`);
      void load();
    } catch (e) {
      toast.error(e instanceof B2BApiError ? e.message : "Couldn't restore it");
    }
  };
  const archiveNow = async (it: AcademicItem) => {
    try {
      await academicApi.archive(institutionId, it.id);
      toast.success(`${it.name} archived`);
      void load();
    } catch (e) {
      toast.error(e instanceof B2BApiError ? e.message : "Couldn't archive it");
      throw e;
    }
  };
  const askArchive = (it: AcademicItem) => (inUse(it) ? setArchiving(it) : void archiveNow(it).catch(() => {}));

  const columns: Column<AcademicItem>[] = [
    {
      key: "name",
      header: "Name",
      sortValue: (i) => i.name.toLowerCase(),
      cell: (i) => {
        const line = childLine(i);
        return (
          <div className={cn("min-w-0", i.status === "archived" && "opacity-60")}>
            <p className="break-words font-semibold text-foreground">{i.name}</p>
            {line ? <p className="mt-0.5 truncate text-[12.5px] font-normal text-muted-foreground">{line}</p> : null}
          </div>
        );
      },
    },
    {
      key: "code",
      header: "Code",
      sortValue: (i) => i.code.toLowerCase(),
      cell: (i) => <span className={cn("inline-block rounded-md bg-muted px-1.5 py-0.5 font-mono text-[12px] text-foreground", i.status === "archived" && "opacity-60")}>{i.code || "—"}</span>,
    },
    ...(parentMeta
      ? [
          {
            key: "parent",
            header: parentMeta.singular.charAt(0).toUpperCase() + parentMeta.singular.slice(1),
            sortValue: (i: AcademicItem) => (i.parentId ? byId.get(i.parentId)?.name ?? "" : ""),
            cell: (i: AcademicItem) => (
              <span className={cn("text-[13px]", i.parentId ? "text-foreground" : "text-muted-foreground", i.status === "archived" && "opacity-60")}>
                {i.parentId ? byId.get(i.parentId)?.name ?? "—" : meta.parentRequired ? "—" : `Every ${parentMeta.singular}`}
              </span>
            ),
          } satisfies Column<AcademicItem>,
        ]
      : []),
    {
      key: "students",
      header: "Students",
      align: "right",
      sortValue: (i) => i.usage.students,
      cell: (i) => <span className={cn("font-mono tabular-nums", i.status === "archived" && "opacity-60")}>{num(i.usage.students)}</span>,
    },
    {
      key: "batches",
      header: "Batches",
      align: "right",
      sortValue: (i) => i.usage.batches,
      cell: (i) => <span className={cn("font-mono tabular-nums", i.status === "archived" && "opacity-60")}>{num(i.usage.batches)}</span>,
    },
    { key: "status", header: "Status", cell: (i) => <StatusBadge status={i.status} /> },
    {
      key: "updated",
      header: "Updated",
      sortValue: (i) => i.updatedAt,
      hideOnMobile: true,
      cell: (i) => (
        <time dateTime={i.updatedAt} title={shortDate(i.updatedAt)} className="whitespace-nowrap text-[12.5px] text-muted-foreground">
          {relativeTime(i.updatedAt)}
        </time>
      ),
    },
    ...(canManage
      ? [
          {
            key: "actions",
            header: "",
            align: "right",
            hideOnMobile: true,
            cell: (i: AcademicItem) => (
              <RowMenu
                item={i}
                deletable={canDelete(i, items)}
                onEdit={() => setSheet({ open: true, item: i })}
                onArchive={() => askArchive(i)}
                onRestore={() => void restore(i)}
                onDelete={() => setDeleting(i)}
              />
            ),
          } satisfies Column<AcademicItem>,
        ]
      : []),
  ];

  const parentFilterOptions = parentMeta
    ? [
        { value: "", label: `${parentMeta.singular.charAt(0).toUpperCase()}${parentMeta.singular.slice(1)}: All` },
        ...items
          .filter((i) => i.level === meta.parent)
          .sort((a, b) => a.order - b.order || a.name.localeCompare(b.name))
          .map((p) => ({ value: p.id, label: p.status === "archived" ? `${p.name} (archived)` : p.name })),
        ...(!meta.parentRequired ? [{ value: NO_PARENT, label: `Every ${parentMeta.singular}` }] : []),
      ]
    : [];

  const exportRows = () =>
    downloadCsvRows(`${meta.plural.replace(/\s+/g, "-")}.csv`, [
      ["name", "code", ...(parentMeta ? ["parent"] : []), "status", "students", "batches", "notes", "updated"],
      ...rows.map((i) => [
        i.name,
        i.code,
        ...(parentMeta ? [i.parentId ? byId.get(i.parentId)?.name ?? "" : ""] : []),
        i.status,
        i.usage.students,
        i.usage.batches,
        i.notes ?? "",
        i.updatedAt.slice(0, 10),
      ]),
    ]);
  const downloadTemplate = () => downloadCsvRows(`${meta.plural.replace(/\s+/g, "-")}-template.csv`, [["name", "code", "parent"]]);

  const filtered = filters.q || filters.parentId || filters.status !== "active";
  const archivedHere = levelItems.filter((i) => i.status === "archived").length;
  const studentsHere = rows.reduce((s, i) => s + i.usage.students, 0);
  const degreeNames = items.filter((i) => i.level === "degrees" && i.status === "active").map((i) => i.name);
  const deptArchived = archivedOf("departments");

  if (error?.status === 403) {
    return (
      <B2BPage>
        <BlockedState title="You can't open the academic structure" description="Your role doesn't include this page." who="Ask your placement head if you need access." />
      </B2BPage>
    );
  }

  const addLabel = `Add ${meta.singular}`;
  const openAdd = () => setSheet({ open: true, item: null });

  return (
    <B2BPage className="pb-24 md:pb-0">
      <PageHero
        eyebrow="Manage"
        title="Academic"
        accent="structure"
        description="Set up degrees, departments, specialisations, sections and academic years once. Batches, student filters and every report use these lists."
        kpis={[
            {
              label: "Degrees",
              value: data ? num(activeOf("degrees")) : "—",
              hint: degreeNames.length ? degreeNames.slice(0, 3).join(" · ") + (degreeNames.length > 3 ? " …" : "") : "None yet",
              icon: GraduationCap,
            },
            { label: "Departments", value: data ? num(activeOf("departments")) : "—", hint: deptArchived ? `${deptArchived} archived` : "None archived", icon: Building2 },
            { label: "Specialisations", value: data ? num(activeOf("specialisations")) : "—", hint: "Optional tracks", icon: Sparkles },
            {
              label: "Sections & years",
              value: data ? `${num(activeOf("sections"))} · ${num(activeOf("academicYears"))}` : "—",
              hint: "Sections · academic years",
              icon: CalendarRange,
            },
          ]}
      />
      <SectionCard bodyClassName="p-0">
        <div className="border-b border-border p-3 sm:p-4">
          <PageTabs
            label="Academic lists"
            idBase="academic"
            value={level}
            onChange={setLevel}
            tabs={LEVEL_ORDER.map((l) => ({ key: l, label: LEVELS[l].title, count: data ? activeOf(l) : undefined }))}
          />
        </div>
        <PageTabPanel idBase="academic" tabKey={level} className="rounded-none">
          <div className="space-y-4 p-4 sm:p-5 md:p-6">
            <header className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div className="min-w-0">
                <h2 className="text-[17px] font-bold tracking-tight text-foreground">{meta.title}</h2>
                <p className="mt-1 text-[13px] text-muted-foreground">{meta.help}</p>
              </div>
              {canManage ? (
                <div className="flex flex-wrap gap-2">
                  <Button variant="outline" onClick={() => setImportOpen(true)}>
                    <Upload className="size-4" aria-hidden /> Import CSV
                  </Button>
                  <Button onClick={openAdd} className="hidden md:inline-flex">
                    <Plus className="size-4" aria-hidden /> {addLabel}
                  </Button>
                </div>
              ) : null}
            </header>

            {canManage ? (
              <p className="flex gap-2 rounded-xl border border-primary/20 bg-primary/5 px-3.5 py-2.5 text-[13px] text-foreground">
                <Info className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
                <span>Items used by students or batches can be archived but not deleted — old reports keep their names.</span>
              </p>
            ) : (
              <p className="flex gap-2 rounded-xl border border-border bg-muted/30 px-3.5 py-2.5 text-[13px] text-muted-foreground">
                <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
                <span>You can view these lists. Your placement head or a coordinator can change them.</span>
              </p>
            )}

            {levelItems.length ? (
              <Toolbar className="flex-col items-stretch gap-3 sm:flex-row sm:flex-wrap sm:items-end sm:justify-start">
                <label className="flex min-w-0 flex-1 flex-col gap-1 text-[12px] font-medium text-muted-foreground sm:min-w-[220px]">
                  Search
                  <span className="flex items-center gap-2">
                    <Search className="pointer-events-none size-4 shrink-0 text-muted-foreground" aria-hidden />
                    <input
                      type="search"
                      value={filters.q}
                      onChange={(e) => setFilters((f) => ({ ...f, q: e.target.value }))}
                      placeholder="Name or code"
                      aria-label={`Search ${meta.plural}`}
                      className={cn(controlClass, "h-10 min-w-0 flex-1")}
                    />
                  </span>
                </label>
                {parentMeta ? (
                  <label className="flex min-w-0 flex-col gap-1 text-[12px] font-medium text-muted-foreground sm:w-52">
                    {parentMeta.singular.charAt(0).toUpperCase() + parentMeta.singular.slice(1)}
                    <SelectControl ariaLabel={`Filter by ${parentMeta.singular}`} className="h-10" value={filters.parentId} onChange={(v) => setFilters((f) => ({ ...f, parentId: v }))} options={parentFilterOptions} />
                  </label>
                ) : null}
                <label className="flex min-w-0 flex-col gap-1 text-[12px] font-medium text-muted-foreground sm:w-40">
                  Status
                  <SelectControl
                    ariaLabel="Filter by status"
                    className="h-10"
                    value={filters.status}
                    onChange={(v) => setFilters((f) => ({ ...f, status: v as ItemFilters["status"] }))}
                    options={STATUS_OPTIONS}
                  />
                </label>
              </Toolbar>
            ) : null}

            <DataTable
              rows={rows}
              columns={columns}
              rowKey={(i) => i.id}
              loading={loading && !data}
              error={error ? error.message : null}
              onRetry={() => {
                setLoading(true);
                void load();
              }}
              caption={meta.title}
              pageSize={50}
              mobileActions={
                canManage
                  ? (i) => (
                      <div className="flex w-full justify-end">
                        <RowMenu
                          item={i}
                          deletable={canDelete(i, items)}
                          onEdit={() => setSheet({ open: true, item: i })}
                          onArchive={() => askArchive(i)}
                          onRestore={() => void restore(i)}
                          onDelete={() => setDeleting(i)}
                        />
                      </div>
                    )
                  : undefined
              }
              empty={
                levelItems.length ? (
                  <EmptyState
                    icon={Search}
                    title={`No ${meta.plural} match these filters`}
                    description={filters.status === "active" && archivedHere ? `${archivedHere} archived ${archivedHere === 1 ? meta.singular : meta.plural} hidden. Change Status to see them.` : "Try a different search."}
                    action={
                      filtered ? (
                        <Button variant="outline" onClick={() => setFilters(EMPTY_FILTERS)}>
                          Clear filters
                        </Button>
                      ) : undefined
                    }
                  />
                ) : (
                  <LevelEmpty institutionId={institutionId} level={level} items={items} canManage={canManage} onAdd={openAdd} onImport={() => setImportOpen(true)} onCreated={() => void load()} />
                )
              }
            />

            {levelItems.length ? (
              <footer className="flex flex-col gap-3 border-t border-border pt-4 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-[12.5px] text-muted-foreground">
                  {[plural(rows.length, meta), `${num(studentsHere)} students`, archivedHere ? `${archivedHere} archived` : null].filter(Boolean).join(" · ")}
                </p>
                <div className="flex flex-wrap gap-2">
                  {canManage ? (
                    <Button variant="ghost" size="sm" onClick={downloadTemplate}>
                      <FileDown className="size-4" aria-hidden /> Download template
                    </Button>
                  ) : null}
                  <Button variant="outline" size="sm" onClick={exportRows} disabled={!rows.length}>
                    <Download className="size-4" aria-hidden /> Export CSV
                  </Button>
                </div>
              </footer>
            ) : null}
          </div>
        </PageTabPanel>
      </SectionCard>

      {canManage ? (
        <Button onClick={openAdd} className="fixed bottom-5 right-4 z-40 h-12 rounded-full px-5 shadow-lg md:hidden">
          <Plus className="size-4" aria-hidden /> {addLabel}
        </Button>
      ) : null}

      <AcademicItemSheet
        institutionId={institutionId}
        level={level}
        open={sheet.open}
        onOpenChange={(o) => setSheet((s) => ({ ...s, open: o }))}
        item={sheet.item}
        items={items}
        defaultParentId={filters.parentId && filters.parentId !== NO_PARENT ? filters.parentId : undefined}
        onSaved={() => void load()}
      />
      <ImportCsvDialog institutionId={institutionId} level={level} open={importOpen} onOpenChange={setImportOpen} onImported={() => void load()} />
      <ConfirmDialog
        open={!!archiving}
        onOpenChange={(o) => !o && setArchiving(null)}
        title={`Archive “${archiving?.name ?? ""}”?`}
        description={
          archiving ? (
            <div className="space-y-3">
              <p>It stays on students, batches and old reports, but won&apos;t be offered for new batches or filters. You can restore it any time.</p>
              <div className="grid grid-cols-2 gap-2 rounded-xl border border-border bg-muted/30 p-3 text-foreground">
                <div>
                  <p className="font-mono text-[18px] font-semibold tabular-nums">{num(archiving.usage.students)}</p>
                  <p className="text-[12px] text-muted-foreground">students</p>
                </div>
                <div>
                  <p className="font-mono text-[18px] font-semibold tabular-nums">{num(archiving.usage.batches)}</p>
                  <p className="text-[12px] text-muted-foreground">{archiving.usage.batches === 1 ? "batch" : "batches"}</p>
                </div>
              </div>
            </div>
          ) : (
            ""
          )
        }
        confirmLabel="Archive"
        onConfirm={async () => {
          if (!archiving) return;
          await archiveNow(archiving).catch(() => {});
          setArchiving(null);
        }}
      />
      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(o) => !o && setDeleting(null)}
        title={`Delete “${deleting?.name ?? ""}”?`}
        description={`Nothing uses this ${meta.singular}, so it can be removed. This can't be undone.`}
        confirmLabel="Delete"
        destructive
        onConfirm={async () => {
          if (!deleting) return;
          try {
            await academicApi.remove(institutionId, deleting.id);
            toast.success(`${deleting.name} deleted`);
            setDeleting(null);
            void load();
          } catch (e) {
            toast.error(e instanceof B2BApiError ? e.message : "Couldn't delete it");
          }
        }}
      />
    </B2BPage>
  );
}

/** First-run state for a level: start from a template, add one, or import a CSV. */
function LevelEmpty({
  institutionId,
  level,
  items,
  canManage,
  onAdd,
  onImport,
  onCreated,
}: {
  institutionId: string;
  level: AcademicLevel;
  items: AcademicItem[];
  canManage: boolean;
  onAdd: () => void;
  onImport: () => void;
  onCreated: () => void;
}) {
  const meta = LEVELS[level];
  const parentMeta = meta.parent ? LEVELS[meta.parent] : null;
  const parents = meta.parent ? items.filter((i) => i.level === meta.parent && i.status === "active") : [];
  const [parentId, setParentId] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [added, setAdded] = useState<string[]>([]);
  useEffect(() => {
    setParentId("");
    setAdded([]);
  }, [level]);
  const needsParent = meta.parentRequired && !parentId;
  const presets = meta.presets();

  const create = async (names: string[]) => {
    const taken = items.filter((i) => i.level === level).map((i) => i.code);
    let made = 0;
    for (const name of names) {
      setBusy(name);
      try {
        const code = suggestCode(name, taken);
        taken.push(code);
        await academicApi.create(institutionId, { level, name, code, ...(meta.parent && parentId ? { parentId } : {}) });
        setAdded((a) => [...a, name]);
        made++;
      } catch (e) {
        toast.error(e instanceof B2BApiError ? `${name}: ${e.message}` : `Couldn't add ${name}`);
      }
    }
    setBusy(null);
    if (made) {
      toast.success(`Added ${plural(made, meta)}`);
      onCreated();
    }
  };

  if (!canManage) {
    return <EmptyState icon={Layers} title={`No ${meta.plural} yet`} description="Your placement team hasn't set these up yet." />;
  }
  if (meta.parentRequired && parentMeta && !parents.length) {
    return (
      <EmptyState
        icon={Layers}
        title={`Add a ${parentMeta.singular} first`}
        description={`Each ${meta.singular} sits under a ${parentMeta.singular}. Add ${parentMeta.plural} on the ${parentMeta.title} tab, then come back.`}
      />
    );
  }
  const remaining = presets.filter((p) => !added.includes(p));
  return (
    <div className="rounded-2xl border border-dashed border-border px-4 py-8 text-center sm:px-6">
      <div className="mx-auto grid size-14 place-items-center rounded-2xl bg-primary/10 text-primary">
        <Layers className="size-6" aria-hidden />
      </div>
      <h3 className="mt-4 text-[17px] font-bold tracking-tight text-foreground">No {meta.plural} yet</h3>
      <p className="mx-auto mt-1.5 max-w-md text-[13.5px] text-muted-foreground">Start from a template, add them one by one, or import a CSV.</p>

      <div className="mx-auto mt-5 max-w-xl text-left">
        <p className="text-[12px] font-semibold uppercase tracking-wide text-muted-foreground">Start from a template</p>
        {parentMeta && parents.length ? (
          <label className="mt-2 flex flex-col gap-1 text-[12px] font-medium text-muted-foreground sm:w-64">
            Add under {meta.parentRequired ? "" : "(optional) "}
            <SelectControl
              ariaLabel={`${parentMeta.singular} for the template items`}
              value={parentId}
              onChange={setParentId}
              placeholder={`Choose a ${parentMeta.singular}`}
              options={[...(meta.parentRequired ? [] : [{ value: "", label: `Every ${parentMeta.singular}` }]), ...parents.map((p) => ({ value: p.id, label: p.name }))]}
            />
          </label>
        ) : null}
        <ul className="mt-3 flex flex-wrap gap-2" aria-label="Template items">
          {presets.map((p) => {
            const done = added.includes(p);
            return (
              <li key={p}>
                <button
                  type="button"
                  disabled={done || !!busy || needsParent}
                  onClick={() => void create([p])}
                  aria-label={done ? `${p} added` : `Add ${p}`}
                  className={cn(
                    "inline-flex h-9 items-center gap-1.5 rounded-full border px-3 text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed",
                    done ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300" : "border-border bg-card text-foreground hover:border-primary hover:text-primary disabled:opacity-50",
                  )}
                >
                  {busy === p ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : <Plus className="size-3.5" aria-hidden />}
                  {p}
                </button>
              </li>
            );
          })}
        </ul>
        {needsParent ? <p className="mt-2 text-[12px] text-muted-foreground">Choose a {parentMeta?.singular} to use the template.</p> : null}
      </div>

      <div className="mt-6 flex flex-col justify-center gap-2 min-[420px]:flex-row min-[420px]:flex-wrap">
        {remaining.length > 1 ? (
          <Button variant="outline" disabled={!!busy || needsParent} onClick={() => void create(remaining)}>
            Add all {remaining.length}
          </Button>
        ) : null}
        <Button variant="outline" onClick={onImport}>
          <Upload className="size-4" aria-hidden /> Import CSV
        </Button>
        <Button onClick={onAdd}>
          <Plus className="size-4" aria-hidden /> Add {meta.singular}
        </Button>
      </div>
    </div>
  );
}
