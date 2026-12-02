"use client";

import { useRef, useState } from "react";
import { Check, CheckCircle2, Download, FileUp, Loader2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { dash2026Scope } from "@/components/dashboard-2026/ui";
import { SelectControl } from "@/components/b2b/form";
import { B2BApiError, academicApi, type AcademicImportDto, type AcademicLevel } from "@/lib/b2b/api";
import { cn } from "@/lib/utils";
import { downloadCsvRows } from "./download";
import { LEVELS, MAX_IMPORT_ROWS, autoMapColumns, buildImportRows, parseCsvTable, plural, type ColumnMap } from "./model";

const STEPS = ["Upload file", "Match columns", "Check rows", "Import"] as const;
const MAX_BYTES = 2 * 1024 * 1024;
const RESULT_BADGE = { ready: { variant: "success", label: "Ready" }, exists: { variant: "neutral", label: "Already exists" }, error: { variant: "danger", label: "Needs a fix" } } as const;

/** Import a level's items from CSV: upload → match columns → check rows (dry run) → import. */
export function ImportCsvDialog({
  institutionId,
  level,
  open,
  onOpenChange,
  onImported,
}: {
  institutionId: string;
  level: AcademicLevel;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onImported: () => void;
}) {
  const meta = LEVELS[level];
  const parentMeta = meta.parent ? LEVELS[meta.parent] : null;
  const [step, setStep] = useState(0);
  const [fileName, setFileName] = useState("");
  const [headers, setHeaders] = useState<string[]>([]);
  const [rows, setRows] = useState<string[][]>([]);
  const [map, setMap] = useState<ColumnMap>({ name: -1, code: -1, parent: -1 });
  const [check, setCheck] = useState<AcademicImportDto | null>(null);
  const [created, setCreated] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const reset = () => {
    setStep(0);
    setFileName("");
    setHeaders([]);
    setRows([]);
    setCheck(null);
    setCreated(0);
    setError(null);
    setBusy(false);
  };

  const readFile = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    if (!/\.csv$/i.test(file.name)) return setError("Choose a .csv file. In Excel, use File → Save as → CSV UTF-8.");
    if (file.size > MAX_BYTES) return setError("That file is larger than 2 MB. Split it into smaller files.");
    const text = await file.text();
    const t = parseCsvTable(text);
    if (!t.headers.length || !t.rows.length) return setError("We couldn't find any rows. The first row should be the column names, then one row per item.");
    if (t.rows.length > MAX_IMPORT_ROWS) return setError(`That file has ${t.rows.length.toLocaleString("en-IN")} rows. Import up to ${MAX_IMPORT_ROWS.toLocaleString("en-IN")} at a time.`);
    setFileName(file.name);
    setHeaders(t.headers);
    setRows(t.rows);
    setMap(autoMapColumns(t.headers, level));
    setStep(1);
  };

  const runCheck = async () => {
    if (map.name < 0) return setError("Choose the column that holds the name.");
    setError(null);
    setBusy(true);
    try {
      setCheck(await academicApi.importRows(institutionId, { level, rows: buildImportRows(rows, map), dryRun: true }));
      setStep(2);
    } catch (e) {
      setError(e instanceof B2BApiError ? e.message : "Couldn't check the rows");
    } finally {
      setBusy(false);
    }
  };

  const runImport = async () => {
    setError(null);
    setBusy(true);
    try {
      const res = await academicApi.importRows(institutionId, { level, rows: buildImportRows(rows, map), dryRun: false });
      setCheck(res);
      setCreated(res.created);
      setStep(3);
      onImported();
    } catch (e) {
      setError(e instanceof B2BApiError ? e.message : "Couldn't import the rows");
    } finally {
      setBusy(false);
    }
  };

  const downloadErrors = () => {
    if (!check) return;
    const bad = check.rows.filter((r) => r.result === "error");
    downloadCsvRows(`${meta.plural.replace(/\s+/g, "-")}-rows-with-errors.csv`, [
      ["row", "name", "code", ...(parentMeta ? ["parent"] : []), "message"],
      ...bad.map((r) => [r.row, r.name, r.code, ...(parentMeta ? [r.parent] : []), r.message ?? ""]),
    ]);
  };

  const columnOptions = [{ value: "-1", label: "Don't import" }, ...headers.map((h, i) => ({ value: String(i), label: h || `Column ${i + 1}` }))];
  const sample = (col: number) => (col >= 0 ? rows.slice(0, 3).map((r) => r[col]).filter(Boolean).join(", ") : "");
  const fields: { key: keyof ColumnMap; label: string; required?: boolean }[] = [
    { key: "name", label: "Name", required: true },
    { key: "code", label: "Short code" },
    ...(parentMeta ? [{ key: "parent" as const, label: `${parentMeta.singular.charAt(0).toUpperCase()}${parentMeta.singular.slice(1)} (name or code)`, required: meta.parentRequired }] : []),
  ];

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o) reset();
        onOpenChange(o);
      }}
    >
      <DialogContent closeVariant="round" className={cn(dash2026Scope, "max-h-[90dvh] w-[calc(100%-2rem)] max-w-3xl gap-5 overflow-y-auto rounded-[22px] p-5 sm:p-6")}>
        <DialogHeader className="pr-10 text-left">
          <DialogTitle className="text-[18px] font-bold tracking-tight">Import {meta.plural} from CSV</DialogTitle>
          <DialogDescription>One row per {meta.singular}. Existing {meta.plural} with the same code or name are skipped.</DialogDescription>
        </DialogHeader>

        <ol aria-label="Import steps" className="grid grid-cols-4 gap-2">
          {STEPS.map((s, i) => (
            <li key={s} aria-current={i === step ? "step" : undefined} className="min-w-0">
              <div className={cn("h-1 rounded-full", i <= step ? "bg-primary" : "bg-muted")} aria-hidden />
              <p className={cn("mt-1.5 flex items-center gap-1 truncate text-[12px]", i === step ? "font-semibold text-foreground" : "text-muted-foreground")}>
                {i < step ? <Check className="size-3 shrink-0 text-primary" aria-hidden /> : <span className="tabular-nums">{i + 1}.</span>}
                <span className="truncate">{s}</span>
                {i < step ? <span className="sr-only">(done)</span> : null}
              </p>
            </li>
          ))}
        </ol>

        {error ? (
          <p role="alert" className="rounded-xl border border-destructive/30 bg-destructive/5 px-3.5 py-2.5 text-[13px] text-destructive">
            {error}
          </p>
        ) : null}

        {step === 0 ? (
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              void readFile(e.dataTransfer.files?.[0]);
            }}
            className={cn("rounded-2xl border-2 border-dashed px-5 py-10 text-center transition-colors", dragging ? "border-primary bg-primary/5" : "border-border")}
          >
            <div className="mx-auto grid size-12 place-items-center rounded-2xl bg-primary/10 text-primary">
              <FileUp className="size-5" aria-hidden />
            </div>
            <p className="mt-3 text-[14.5px] font-semibold text-foreground">Drop a CSV file here</p>
            <p className="mt-1 text-[12.5px] text-muted-foreground">
              .csv only, up to {MAX_IMPORT_ROWS.toLocaleString("en-IN")} rows. Columns: name, code{parentMeta ? `, ${parentMeta.singular}` : ""}.
            </p>
            <input
              ref={inputRef}
              type="file"
              accept=".csv,text/csv"
              className="sr-only"
              tabIndex={-1}
              aria-hidden
              onChange={(e) => {
                void readFile(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
            <Button type="button" variant="outline" className="mt-4" onClick={() => inputRef.current?.click()}>
              <Upload className="size-4" aria-hidden /> Choose file
            </Button>
          </div>
        ) : null}

        {step === 1 ? (
          <div className="space-y-4">
            <p className="text-[13px] text-muted-foreground">
              <span className="font-medium text-foreground">{fileName}</span> · {rows.length.toLocaleString("en-IN")} rows. Tell us which column is which.
            </p>
            <div className="space-y-3">
              {fields.map((f) => (
                <div key={f.key} className="grid gap-1.5 sm:grid-cols-[180px_minmax(0,1fr)] sm:items-center sm:gap-3">
                  <span id={`map-${f.key}`} className="text-[13px] font-medium text-foreground">
                    {f.label}
                    {f.required ? <span className="text-destructive"> *</span> : null}
                  </span>
                  <div className="min-w-0">
                    <SelectControl
                      ariaLabel={`Column for ${f.label}`}
                      value={String(map[f.key])}
                      onChange={(v) => setMap((m) => ({ ...m, [f.key]: Number(v) }))}
                      options={f.key === "name" ? columnOptions.slice(1) : columnOptions}
                    />
                    {sample(map[f.key]) ? <p className="mt-1 truncate text-[12px] text-muted-foreground">e.g. {sample(map[f.key])}</p> : null}
                  </div>
                </div>
              ))}
            </div>
            <div className="flex flex-col-reverse gap-2 border-t border-border pt-4 sm:flex-row sm:justify-end">
              <Button type="button" variant="outline" onClick={reset} disabled={busy}>
                Back
              </Button>
              <Button type="button" onClick={() => void runCheck()} disabled={busy || map.name < 0}>
                {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
                Check rows
              </Button>
            </div>
          </div>
        ) : null}

        {step === 2 && check ? (
          <div className="space-y-4">
            <div className="flex flex-wrap gap-2" role="status">
              <Badge variant="success">{check.summary.ready.toLocaleString("en-IN")} ready</Badge>
              {check.summary.errors ? <Badge variant="danger">{check.summary.errors.toLocaleString("en-IN")} need a fix</Badge> : null}
              {check.summary.exists ? <Badge variant="neutral">{check.summary.exists.toLocaleString("en-IN")} already exist — will be skipped</Badge> : null}
            </div>
            <PreviewTable check={check} showParent={!!parentMeta} parentLabel={parentMeta?.singular ?? ""} />
            <div className="flex flex-col-reverse gap-2 border-t border-border pt-4 sm:flex-row sm:justify-end">
              <Button type="button" variant="outline" onClick={() => setStep(1)} disabled={busy}>
                Back
              </Button>
              {check.summary.errors ? (
                <Button type="button" variant="ghost" onClick={downloadErrors} disabled={busy}>
                  <Download className="size-4" aria-hidden /> Download rows with errors
                </Button>
              ) : null}
              <Button type="button" onClick={() => void runImport()} disabled={busy || check.summary.ready === 0}>
                {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
                Import {plural(check.summary.ready, meta)}
              </Button>
            </div>
          </div>
        ) : null}

        {step === 3 ? (
          <div className="space-y-4 text-center" role="status">
            <div className="mx-auto grid size-12 place-items-center rounded-2xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
              <CheckCircle2 className="size-6" aria-hidden />
            </div>
            <p className="text-[16px] font-bold text-foreground">Added {plural(created, meta)}</p>
            {check && (check.summary.exists || check.summary.errors) ? (
              <p className="text-[13px] text-muted-foreground">
                {[check.summary.exists ? `${check.summary.exists} already existed` : null, check.summary.errors ? `${check.summary.errors} had errors` : null].filter(Boolean).join(" · ")} and were skipped.
              </p>
            ) : null}
            <div className="flex flex-col-reverse justify-center gap-2 pt-2 sm:flex-row">
              {check?.summary.errors ? (
                <Button type="button" variant="outline" onClick={downloadErrors}>
                  <Download className="size-4" aria-hidden /> Download rows with errors
                </Button>
              ) : null}
              <Button
                type="button"
                onClick={() => {
                  reset();
                  onOpenChange(false);
                }}
              >
                Done
              </Button>
            </div>
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function PreviewTable({ check, showParent, parentLabel }: { check: AcademicImportDto; showParent: boolean; parentLabel: string }) {
  const shown = check.rows.slice(0, 200);
  return (
    <div className="max-h-[42dvh] overflow-auto rounded-xl border border-border">
      <table className="w-full border-collapse text-[13px]">
        <caption className="sr-only">Rows in the file and what will happen to each</caption>
        <thead className="sticky top-0 bg-muted text-[11.5px] uppercase tracking-wide text-muted-foreground">
          <tr>
            <th scope="col" className="px-3 py-2 text-left font-semibold">Row</th>
            <th scope="col" className="px-3 py-2 text-left font-semibold">Name</th>
            <th scope="col" className="px-3 py-2 text-left font-semibold">Code</th>
            {showParent ? <th scope="col" className="px-3 py-2 text-left font-semibold">{parentLabel}</th> : null}
            <th scope="col" className="px-3 py-2 text-left font-semibold">Result</th>
          </tr>
        </thead>
        <tbody>
          {shown.map((r) => {
            const b = RESULT_BADGE[r.result];
            return (
              <tr key={r.row} className={cn("border-t border-border align-top", r.result === "error" && "bg-destructive/5")}>
                <td className="px-3 py-2 font-mono text-muted-foreground">{r.row}</td>
                <td className="max-w-[220px] break-words px-3 py-2 font-medium text-foreground">{r.name || <span className="text-muted-foreground">—</span>}</td>
                <td className="px-3 py-2 font-mono">{r.code || "—"}</td>
                {showParent ? <td className="max-w-[180px] break-words px-3 py-2">{r.parent || "—"}</td> : null}
                <td className="px-3 py-2">
                  <Badge variant={b.variant} className="whitespace-nowrap">
                    {b.label}
                  </Badge>
                  {r.message ? <p className="mt-1 text-[12px] text-muted-foreground">{r.message}</p> : null}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {check.rows.length > shown.length ? <p className="border-t border-border px-3 py-2 text-[12px] text-muted-foreground">Showing the first {shown.length} of {check.rows.length} rows.</p> : null}
    </div>
  );
}
