"use client";

import { useMemo, useState } from "react";
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { EmptyState, ErrorState, SkeletonRows } from "./states";

export type Column<T> = {
  key: string;
  header: string;
  /** Cell content. Defaults to `row[key]`. */
  cell?: (row: T) => React.ReactNode;
  /** Value used for client-side sorting (omit to make the column unsortable). */
  sortValue?: (row: T) => string | number | null | undefined;
  align?: "left" | "right" | "center";
  /** Hidden in the phone card view (e.g. a column already shown as the card title). */
  hideOnMobile?: boolean;
  className?: string;
};

export type SortState = { key: string; dir: "asc" | "desc" } | null;

/**
 * Table for B2B lists.
 * - md and up: a normal table (one scroll container only, wide tables scroll inside it).
 * - Below md: each row is a stacked card with label/value pairs, so nothing is squeezed.
 * - Loading skeleton, empty and error states built in.
 * - Optional client-side sort/pagination, or controlled server-side paging via `page`.
 * - Optional row selection for bulk actions.
 */
export function DataTable<T>({
  rows,
  columns,
  rowKey,
  loading,
  error,
  onRetry,
  empty,
  onRowClick,
  mobileTitle,
  mobileActions,
  selectable,
  selected,
  onSelectedChange,
  pageSize = 20,
  page,
  caption,
  className,
}: {
  rows: T[];
  columns: Column<T>[];
  rowKey: (row: T) => string;
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  empty?: React.ReactNode;
  onRowClick?: (row: T) => void;
  /** Card heading on phones (defaults to the first column). */
  mobileTitle?: (row: T) => React.ReactNode;
  /** Actions shown at the bottom of each phone card. */
  mobileActions?: (row: T) => React.ReactNode;
  selectable?: boolean;
  selected?: Set<string>;
  onSelectedChange?: (next: Set<string>) => void;
  pageSize?: number;
  /** Server-side paging: when given, rows are shown as-is and these controls drive paging. */
  page?: { index: number; total: number; size: number; onChange: (index: number) => void };
  /** Accessible table caption (visually hidden). */
  caption?: string;
  className?: string;
}) {
  const [sort, setSort] = useState<SortState>(null);
  const [localPage, setLocalPage] = useState(0);

  const sorted = useMemo(() => {
    if (!sort) return rows;
    const col = columns.find((c) => c.key === sort.key);
    if (!col?.sortValue) return rows;
    const get = col.sortValue;
    return [...rows].sort((a, b) => {
      const va = get(a);
      const vb = get(b);
      if (va == null && vb == null) return 0;
      if (va == null) return 1;
      if (vb == null) return -1;
      const cmp = typeof va === "number" && typeof vb === "number" ? va - vb : String(va).localeCompare(String(vb));
      return sort.dir === "asc" ? cmp : -cmp;
    });
  }, [rows, columns, sort]);

  const pageCount = page ? Math.max(1, Math.ceil(page.total / page.size)) : Math.max(1, Math.ceil(sorted.length / pageSize));
  const pageIndex = page ? page.index : Math.min(localPage, pageCount - 1);
  const visible = page ? sorted : sorted.slice(pageIndex * pageSize, pageIndex * pageSize + pageSize);
  const total = page ? page.total : sorted.length;

  const allVisibleSelected = selectable && visible.length > 0 && visible.every((r) => selected?.has(rowKey(r)));
  const toggleAll = () => {
    if (!onSelectedChange) return;
    const next = new Set(selected);
    if (allVisibleSelected) visible.forEach((r) => next.delete(rowKey(r)));
    else visible.forEach((r) => next.add(rowKey(r)));
    onSelectedChange(next);
  };
  const toggleOne = (key: string) => {
    if (!onSelectedChange) return;
    const next = new Set(selected);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    onSelectedChange(next);
  };
  const go = (i: number) => (page ? page.onChange(i) : setLocalPage(i));
  const toggleSort = (key: string) =>
    setSort((s) => (s?.key !== key ? { key, dir: "asc" } : s.dir === "asc" ? { key, dir: "desc" } : null));

  if (error) return <ErrorState message={error} onRetry={onRetry} />;
  if (loading) return <SkeletonRows rows={6} className={className} />;
  if (!rows.length) return <>{empty ?? <EmptyState title="Nothing here yet" />}</>;

  const alignCls = (a?: Column<T>["align"]) => (a === "right" ? "text-right" : a === "center" ? "text-center" : "text-left");
  const titleOf = (row: T) => (mobileTitle ? mobileTitle(row) : columns[0]?.cell ? columns[0].cell(row) : String((row as Record<string, unknown>)[columns[0]?.key] ?? ""));

  return (
    <div className={cn("min-w-0", className)}>
      {/* md+ : table */}
      <div className="hidden overflow-x-auto rounded-xl border border-border md:block">
        <table className="w-full border-collapse text-[13.5px]">
          {caption ? <caption className="sr-only">{caption}</caption> : null}
          <thead className="bg-muted/40 text-[12px] uppercase tracking-wide text-muted-foreground">
            <tr>
              {selectable ? (
                <th scope="col" className="w-10 px-3 py-3">
                  <input type="checkbox" aria-label="Select all on this page" checked={!!allVisibleSelected} onChange={toggleAll} className="size-4 accent-primary" />
                </th>
              ) : null}
              {columns.map((c) => (
                <th
                  key={c.key}
                  scope="col"
                  aria-sort={sort?.key === c.key ? (sort.dir === "asc" ? "ascending" : "descending") : undefined}
                  className={cn("whitespace-nowrap px-4 py-3 font-semibold", alignCls(c.align), c.className)}
                >
                  {c.sortValue ? (
                    <button type="button" onClick={() => toggleSort(c.key)} className="inline-flex items-center gap-1 hover:text-foreground">
                      {c.header}
                      {sort?.key === c.key ? (
                        sort.dir === "asc" ? <ArrowUp className="size-3.5" aria-hidden /> : <ArrowDown className="size-3.5" aria-hidden />
                      ) : null}
                    </button>
                  ) : (
                    c.header
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {visible.map((row) => {
              const k = rowKey(row);
              return (
                <tr
                  key={k}
                  onClick={onRowClick ? () => onRowClick(row) : undefined}
                  className={cn("border-t border-border transition-colors", onRowClick && "cursor-pointer hover:bg-muted/40")}
                >
                  {selectable ? (
                    <td className="px-3 py-3" onClick={(e) => e.stopPropagation()}>
                      <input type="checkbox" aria-label="Select row" checked={selected?.has(k) ?? false} onChange={() => toggleOne(k)} className="size-4 accent-primary" />
                    </td>
                  ) : null}
                  {columns.map((c) => (
                    <td key={c.key} className={cn("px-4 py-3 align-middle text-foreground", alignCls(c.align), c.className)}>
                      {c.cell ? c.cell(row) : String((row as Record<string, unknown>)[c.key] ?? "—")}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* phones : stacked cards */}
      <ul className="space-y-2 md:hidden" aria-label={caption}>
        {visible.map((row) => {
          const k = rowKey(row);
          return (
            <li key={k} className="rounded-[16px] border border-border bg-background/60 p-4">
              <div className="flex items-start gap-3">
                {selectable ? (
                  <input type="checkbox" aria-label="Select row" checked={selected?.has(k) ?? false} onChange={() => toggleOne(k)} className="mt-1 size-4 accent-primary" />
                ) : null}
                <button
                  type="button"
                  disabled={!onRowClick}
                  onClick={onRowClick ? () => onRowClick(row) : undefined}
                  className="min-w-0 flex-1 text-left text-[14.5px] font-semibold text-foreground disabled:cursor-default"
                >
                  {titleOf(row)}
                </button>
              </div>
              <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2">
                {columns.slice(mobileTitle ? 0 : 1).filter((c) => !c.hideOnMobile).map((c) => (
                  <div key={c.key} className="min-w-0">
                    <dt className="text-[11.5px] text-muted-foreground">{c.header}</dt>
                    <dd className="mt-0.5 min-w-0 break-words text-[13px] text-foreground">{c.cell ? c.cell(row) : String((row as Record<string, unknown>)[c.key] ?? "—")}</dd>
                  </div>
                ))}
              </dl>
              {mobileActions ? <div className="mt-3 flex flex-wrap gap-2 border-t border-border pt-3">{mobileActions(row)}</div> : null}
            </li>
          );
        })}
      </ul>

      {pageCount > 1 ? (
        <div className="mt-3 flex items-center justify-between gap-2 text-[12.5px] text-muted-foreground">
          <span>
            {pageIndex * (page?.size ?? pageSize) + 1}–{Math.min(total, (pageIndex + 1) * (page?.size ?? pageSize))} of {total}
          </span>
          <div className="flex gap-1">
            <Button variant="outline" size="sm" className="h-9 rounded-lg" disabled={pageIndex === 0} onClick={() => go(pageIndex - 1)} aria-label="Previous page">
              <ChevronLeft className="size-4" aria-hidden />
            </Button>
            <Button variant="outline" size="sm" className="h-9 rounded-lg" disabled={pageIndex >= pageCount - 1} onClick={() => go(pageIndex + 1)} aria-label="Next page">
              <ChevronRight className="size-4" aria-hidden />
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
