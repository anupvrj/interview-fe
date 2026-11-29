"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Check, Copy, Download, FileUp, KeyRound, Loader2, Mail, Upload } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { B2BApiError, membersApi, rosterApi, type BatchDto, type ImportPreviewDto, type ImportResultDto, type ImportRowStatus, type SeatsDto } from "@/lib/b2b/api";
import { cn } from "@/lib/utils";
import { PageTabs } from "./PageTabs";
import { StatusBadge } from "./StatusBadge";
import { FormSection, SelectField, TextAreaField, TextField } from "./form";

type Mode = "invite" | "password" | "import";
const MODES = [
  { key: "invite" as const, label: "Invite by email" },
  { key: "password" as const, label: "Temporary password" },
  { key: "import" as const, label: "Import CSV" },
];

const EMAIL_RX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
export function parseEmailList(text: string): { valid: string[]; invalid: string[] } {
  const parts = text.split(/[\s,;]+/).map((s) => s.trim().toLowerCase()).filter(Boolean);
  const valid = [...new Set(parts.filter((p) => EMAIL_RX.test(p)))];
  const invalid = parts.filter((p) => !EMAIL_RX.test(p));
  return { valid, invalid };
}

const ROW_TONE: Record<ImportRowStatus, string> = {
  invite: "scheduled",
  invite_link: "scheduled",
  add_to_batch: "active",
  already_invited: "pending",
  other_institute: "failed",
  staff: "failed",
  invalid_email: "failed",
  duplicate: "cancelled",
  unknown_batch: "failed",
  batch_required: "failed",
  missing_email: "failed",
};
const ROW_LABEL: Record<ImportRowStatus, string> = {
  invite: "New",
  invite_link: "Has account",
  add_to_batch: "Already here",
  already_invited: "Invited before",
  other_institute: "Other institute",
  staff: "Staff",
  invalid_email: "Bad email",
  duplicate: "Duplicate",
  unknown_batch: "Unknown batch",
  batch_required: "Needs a batch",
  missing_email: "No email",
};

function copy(text: string) {
  void navigator.clipboard?.writeText(text).then(
    () => toast.success("Copied"),
    () => toast.error("Couldn't copy — select the text and copy it"),
  );
}

/** Credentials made by a password import, as a CSV the admin can hand out. Built in the browser; never sent anywhere. */
function credentialsCsv(results: ImportResultDto["results"]) {
  const rows = results.filter((r) => r.temporaryPassword).map((r) => `${r.email},${r.temporaryPassword}`);
  return `﻿email,temporary password\r\n${rows.join("\r\n")}\r\n`;
}
function saveText(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Add students: email invitations, one account with a temporary password, or a CSV import. */
export function AddStudents({
  institutionId,
  open,
  onOpenChange,
  batches,
  defaultBatchId,
  onDone,
}: {
  institutionId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  batches: BatchDto[];
  defaultBatchId?: string;
  onDone: () => void;
}) {
  const [mode, setMode] = useState<Mode>("invite");
  const [seats, setSeats] = useState<SeatsDto | null>(null);
  const [batchId, setBatchId] = useState(defaultBatchId ?? "");

  useEffect(() => {
    if (!open) return;
    setBatchId(defaultBatchId ?? "");
    membersApi.seats(institutionId).then(setSeats).catch(() => setSeats(null));
  }, [open, institutionId, defaultBatchId]);

  const batchOptions = batches.filter((b) => b.status === "active").map((b) => ({ value: b.id, label: b.maxStudents ? `${b.name} (${b.memberCount}/${b.maxStudents})` : b.name }));
  const refreshSeats = () => membersApi.seats(institutionId).then(setSeats).catch(() => undefined);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="lg:w-[min(760px,94vw)]">
        <SheetHeader className="border-b border-border px-5 py-4 pr-12">
          <SheetTitle>Add students</SheetTitle>
          <SheetDescription>
            {seats ? (
              <>
                <span className="font-medium text-foreground">{seats.left}</span> of {seats.seats} seats free · {seats.used} in use · {seats.reserved} held by pending invitations
              </>
            ) : (
              "Students join with their own sign-in, or with a temporary password you give them."
            )}
          </SheetDescription>
        </SheetHeader>
        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-5">
          <PageTabs tabs={MODES} value={mode} onChange={setMode} label="How to add students" />
          {mode !== "import" ? (
            <SelectField label="Add to batch" value={batchId} onChange={setBatchId} emptyLabel="No batch for now" options={batchOptions} hint="You can change batches later." />
          ) : null}
          {mode === "invite" ? <InviteForm institutionId={institutionId} batchId={batchId} seatsLeft={seats?.left ?? null} onSent={() => (refreshSeats(), onDone())} /> : null}
          {mode === "password" ? <PasswordForm institutionId={institutionId} batchId={batchId} onCreated={() => (refreshSeats(), onDone())} /> : null}
          {mode === "import" ? <ImportFlow institutionId={institutionId} batchOptions={batchOptions} defaultBatchId={defaultBatchId} onImported={() => (refreshSeats(), onDone())} /> : null}
        </div>
      </SheetContent>
    </Sheet>
  );
}

function InviteForm({ institutionId, batchId, seatsLeft, onSent }: { institutionId: string; batchId: string; seatsLeft: number | null; onSent: () => void }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ sent: string[]; failed: { email: string; message: string }[] } | null>(null);
  const { valid, invalid } = useMemo(() => parseEmailList(text), [text]);
  const tooMany = seatsLeft !== null && valid.length > seatsLeft;

  const send = async () => {
    setBusy(true);
    const sent: string[] = [];
    const failed: { email: string; message: string }[] = [];
    for (const email of valid) {
      try {
        await membersApi.invite(institutionId, { email, batchIds: batchId ? [batchId] : [] });
        sent.push(email);
      } catch (e) {
        failed.push({ email, message: e instanceof B2BApiError ? e.message : "Couldn't send" });
      }
    }
    setResult({ sent, failed });
    setBusy(false);
    if (sent.length) {
      toast.success(`${sent.length} ${sent.length === 1 ? "invitation" : "invitations"} sent`);
      setText(failed.map((f) => f.email).join("\n"));
      onSent();
    }
  };

  return (
    <div className="space-y-4">
      <TextAreaField
        label="Email addresses"
        value={text}
        onChange={setText}
        rows={6}
        placeholder={"asha@college.edu\nravi@college.edu"}
        hint="One per line, or separated by commas. Each student gets a link that works for 7 days. Students who already use InterviewTrix keep their personal account and link it."
        error={invalid.length ? `Not valid: ${invalid.slice(0, 3).join(", ")}${invalid.length > 3 ? ` and ${invalid.length - 3} more` : ""}` : tooMany ? `Only ${seatsLeft} seats are free` : null}
      />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-[13px] text-muted-foreground">{valid.length ? `${valid.length} ${valid.length === 1 ? "student" : "students"} to invite` : "Add at least one email"}</p>
        <Button onClick={() => void send()} disabled={busy || !valid.length || invalid.length > 0 || tooMany}>
          {busy ? <Loader2 className="mr-2 size-4 animate-spin" aria-hidden /> : <Mail className="mr-2 size-4" aria-hidden />}
          Send invitations
        </Button>
      </div>
      {result?.failed.length ? (
        <div role="alert" className="rounded-xl border border-destructive/30 bg-destructive/5 p-3 text-[13px]">
          <p className="font-medium text-foreground">{result.failed.length} couldn&apos;t be invited (left in the box above):</p>
          <ul className="mt-1 space-y-0.5 text-muted-foreground">
            {result.failed.map((f) => (
              <li key={f.email}>
                {f.email} — {f.message}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

function PasswordForm({ institutionId, batchId, onCreated }: { institutionId: string; batchId: string; onCreated: () => void }) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [errors, setErrors] = useState<{ name?: string; email?: string }>({});
  const [busy, setBusy] = useState(false);
  const [created, setCreated] = useState<{ email: string; password: string } | null>(null);

  const create = async () => {
    const e: typeof errors = {};
    if (!name.trim()) e.name = "Enter the student's name";
    if (!EMAIL_RX.test(email.trim())) e.email = "Enter a valid email";
    setErrors(e);
    if (Object.keys(e).length) return;
    setBusy(true);
    try {
      const res = await membersApi.createWithPassword(institutionId, { name: name.trim(), email: email.trim(), batchIds: batchId ? [batchId] : [] });
      setCreated({ email: res.email, password: res.temporaryPassword });
      setName("");
      setEmail("");
      onCreated();
    } catch (x) {
      const b = x instanceof B2BApiError ? x : null;
      if (b?.field === "email" || b?.field === "name") setErrors({ [b.field]: b.message });
      else toast.error(b?.message ?? "Couldn't create the account");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      {created ? (
        <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-4">
          <p className="flex items-center gap-2 text-[14px] font-semibold text-foreground">
            <Check className="size-4 text-emerald-600" aria-hidden /> Account created
          </p>
          <p className="mt-1 text-[13px] text-muted-foreground">Give these to the student privately. They&apos;ll choose their own password when they first sign in. The password isn&apos;t shown again.</p>
          <dl className="mt-3 grid gap-2 text-[13.5px] sm:grid-cols-[auto_1fr_auto] sm:items-center">
            <dt className="text-muted-foreground">Email</dt>
            <dd className="break-all font-medium text-foreground">{created.email}</dd>
            <Button type="button" variant="ghost" size="sm" onClick={() => copy(created.email)} aria-label="Copy email">
              <Copy className="size-4" aria-hidden />
            </Button>
            <dt className="text-muted-foreground">Temporary password</dt>
            <dd className="font-mono font-medium text-foreground" data-testid="temp-password">
              {created.password}
            </dd>
            <Button type="button" variant="ghost" size="sm" onClick={() => copy(created.password)} aria-label="Copy temporary password">
              <Copy className="size-4" aria-hidden />
            </Button>
          </dl>
        </div>
      ) : null}
      <FormSection columns={2} description="For students who can't receive email links. They must set their own password at first sign-in.">
        <TextField label="Full name" required value={name} onChange={setName} error={errors.name} autoComplete="off" />
        <TextField label="Email" type="email" required value={email} onChange={setEmail} error={errors.email} autoComplete="off" hint="They sign in with this email." />
      </FormSection>
      <div className="flex justify-end">
        <Button onClick={() => void create()} disabled={busy}>
          {busy ? <Loader2 className="mr-2 size-4 animate-spin" aria-hidden /> : <KeyRound className="mr-2 size-4" aria-hidden />}
          Create account
        </Button>
      </div>
    </div>
  );
}

function ImportFlow({ institutionId, batchOptions, defaultBatchId, onImported }: { institutionId: string; batchOptions: { value: string; label: string }[]; defaultBatchId?: string; onImported: () => void }) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [csv, setCsv] = useState<string | null>(null);
  const [fileName, setFileName] = useState("");
  const [batchId, setBatchId] = useState(defaultBatchId ?? "");
  const [method, setMethod] = useState<"invite" | "password">("invite");
  const [preview, setPreview] = useState<ImportPreviewDto | null>(null);
  const [result, setResult] = useState<ImportResultDto | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);

  const runPreview = async (text: string, batch: string) => {
    setBusy(true);
    setError(null);
    try {
      setPreview(await rosterApi.importPreview(institutionId, text, batch || undefined));
    } catch (e) {
      setPreview(null);
      setError(e instanceof B2BApiError ? e.message : "Couldn't read the file");
    } finally {
      setBusy(false);
    }
  };

  const onFile = async (f: File | undefined) => {
    if (!f) return;
    if (f.size > 2_000_000) {
      setError("The file is larger than 2 MB");
      return;
    }
    const text = await f.text();
    setFileName(f.name);
    setCsv(text);
    setResult(null);
    void runPreview(text, batchId);
  };

  const commit = async () => {
    if (!csv) return;
    setBusy(true);
    try {
      const res = await rosterApi.importCommit(institutionId, csv, method, batchId || undefined);
      setResult(res);
      setPreview(null);
      onImported();
      toast.success("Import finished");
    } catch (e) {
      toast.error(e instanceof B2BApiError ? e.message : "The import failed");
    } finally {
      setBusy(false);
    }
  };

  const reset = () => {
    setCsv(null);
    setPreview(null);
    setResult(null);
    setFileName("");
    if (fileRef.current) fileRef.current.value = "";
  };

  if (result) {
    const created = result.results.filter((r) => r.temporaryPassword);
    const problems = result.results.filter((r) => r.outcome === "failed" || r.outcome === "skipped");
    return (
      <div className="space-y-4">
        <div className="rounded-2xl border border-border bg-muted/30 p-4">
          <p className="text-[14px] font-semibold text-foreground">Import finished</p>
          <ul className="mt-2 flex flex-wrap gap-2 text-[13px]">
            {Object.entries(result.summary).map(([k, v]) => (
              <li key={k}>
                <StatusBadge status={k === "failed" ? "failed" : k === "skipped" ? "cancelled" : "active"} label={`${v} ${k}`} />
              </li>
            ))}
          </ul>
        </div>
        {created.length ? (
          <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 text-[13.5px]">
            <p className="font-semibold text-foreground">{created.length} accounts were created with temporary passwords</p>
            <p className="mt-1 text-muted-foreground">Download them now and share each one privately. They aren&apos;t stored and can&apos;t be shown again.</p>
            <Button className="mt-3" variant="outline" onClick={() => saveText("temporary-passwords.csv", credentialsCsv(result.results))}>
              <Download className="mr-2 size-4" aria-hidden />
              Download temporary passwords
            </Button>
          </div>
        ) : null}
        {problems.length ? (
          <div className="rounded-xl border border-border p-3 text-[13px]">
            <p className="font-medium text-foreground">Rows not added</p>
            <ul className="mt-1 max-h-48 space-y-0.5 overflow-y-auto text-muted-foreground">
              {problems.map((p) => (
                <li key={p.line}>
                  Row {p.line}: {p.email || "(no email)"} — {p.message}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        <Button variant="outline" onClick={reset}>
          Import another file
        </Button>
      </div>
    );
  }

  const visibleRows = preview ? (showAll ? preview.rows : preview.rows.slice(0, 50)) : [];
  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-dashed border-border p-5 text-center">
        <FileUp className="mx-auto size-6 text-primary" aria-hidden />
        <p className="mt-2 text-[14px] font-medium text-foreground">{fileName || "Choose a CSV file"}</p>
        <p className="mt-1 text-[12.5px] text-muted-foreground">Columns: email (required), name, batch (name or code). Up to 1,000 rows.</p>
        <input ref={fileRef} type="file" accept=".csv,text/csv" className="sr-only" id="student-csv" onChange={(e) => void onFile(e.target.files?.[0])} />
        <div className="mt-3 flex flex-wrap justify-center gap-2">
          <Button type="button" variant="outline" onClick={() => fileRef.current?.click()}>
            <Upload className="mr-2 size-4" aria-hidden />
            {fileName ? "Choose another file" : "Choose file"}
          </Button>
          <Button type="button" variant="ghost" onClick={() => saveText("students-template.csv", "﻿email,name,batch\r\nasha@college.edu,Asha Rao,CSE26A\r\n")}>
            Download template
          </Button>
        </div>
      </div>
      <SelectField
        label="Batch for rows without one"
        value={batchId}
        onChange={(v) => {
          setBatchId(v);
          if (csv) void runPreview(csv, v);
        }}
        emptyLabel="No batch"
        options={batchOptions}
      />
      {error ? (
        <p role="alert" className="rounded-xl border border-destructive/30 bg-destructive/5 px-3 py-2 text-[13px] text-destructive">
          {error}
        </p>
      ) : null}
      {busy && !preview ? (
        <p className="flex items-center gap-2 text-[13px] text-muted-foreground">
          <Loader2 className="size-4 animate-spin" aria-hidden /> Checking the file…
        </p>
      ) : null}
      {preview ? (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2" aria-label="Rows by result">
            {Object.entries(preview.counts).map(([k, v]) => (
              <StatusBadge key={k} status={ROW_TONE[k as ImportRowStatus]} label={`${v} ${ROW_LABEL[k as ImportRowStatus].toLowerCase()}`} />
            ))}
          </div>
          {!preview.fitsSeats ? (
            <p role="alert" className="rounded-xl border border-destructive/30 bg-destructive/5 px-3 py-2 text-[13px] text-foreground">
              This file needs {preview.needSeats} seats but only {preview.seats.left} are free. Remove some rows, or ask InterviewTrix for more seats.
            </p>
          ) : null}
          <div className="overflow-x-auto rounded-xl border border-border">
            <table className="w-full min-w-[520px] text-left text-[13px]">
              <caption className="sr-only">Import preview</caption>
              <thead className="bg-muted/40 text-[12px] text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 font-medium">Row</th>
                  <th className="px-3 py-2 font-medium">Email</th>
                  <th className="px-3 py-2 font-medium">Batch</th>
                  <th className="px-3 py-2 font-medium">Result</th>
                </tr>
              </thead>
              <tbody>
                {visibleRows.map((r) => (
                  <tr key={r.line} className="border-t border-border">
                    <td className="px-3 py-2 tabular-nums text-muted-foreground">{r.line}</td>
                    <td className="px-3 py-2">
                      <span className="break-all text-foreground">{r.email || "—"}</span>
                      {r.name ? <span className="block text-[12px] text-muted-foreground">{r.name}</span> : null}
                    </td>
                    <td className="px-3 py-2 text-muted-foreground">{r.batch ?? (r.batchId ? batchOptions.find((b) => b.value === r.batchId)?.label : "—")}</td>
                    <td className="px-3 py-2">
                      <StatusBadge status={ROW_TONE[r.status]} label={ROW_LABEL[r.status]} />
                      <span className="mt-0.5 block text-[12px] text-muted-foreground">{r.message}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {preview.rows.length > 50 && !showAll ? (
            <Button variant="ghost" size="sm" onClick={() => setShowAll(true)}>
              Show all {preview.rows.length} rows
            </Button>
          ) : null}
          <fieldset className="space-y-2">
            <legend className="text-[13px] font-medium text-foreground">How should new students join?</legend>
            {(
              [
                { v: "invite", t: "Email each one an invitation", d: "They sign in with Google or email. Recommended." },
                { v: "password", t: "Create accounts with temporary passwords", d: "For students without email access. People who already have an account are still invited, so they can link it." },
              ] as const
            ).map((o) => (
              <label key={o.v} className={cn("flex cursor-pointer items-start gap-3 rounded-xl border p-3", method === o.v ? "border-primary bg-primary/5" : "border-border")}>
                <input type="radio" name="import-method" value={o.v} checked={method === o.v} onChange={() => setMethod(o.v)} className="mt-1 accent-primary" />
                <span>
                  <span className="block text-[13.5px] font-medium text-foreground">{o.t}</span>
                  <span className="block text-[12.5px] text-muted-foreground">{o.d}</span>
                </span>
              </label>
            ))}
          </fieldset>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="outline" onClick={reset} disabled={busy}>
              Start over
            </Button>
            <Button onClick={() => void commit()} disabled={busy || !preview.actionable || !preview.fitsSeats}>
              {busy ? <Loader2 className="mr-2 size-4 animate-spin" aria-hidden /> : null}
              Import {preview.actionable} {preview.actionable === 1 ? "student" : "students"}
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
