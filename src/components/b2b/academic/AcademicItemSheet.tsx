"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Info, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { dash2026Scope } from "@/components/dashboard-2026/ui";
import { Field, SelectField, TextAreaField, controlClass } from "@/components/b2b/form";
import { B2BApiError, academicApi, type AcademicItem, type AcademicItemStatus, type AcademicLevel } from "@/lib/b2b/api";
import { cn } from "@/lib/utils";
import { LEVELS, inUse, suggestCode } from "./model";

type Errors = Partial<Record<"name" | "code" | "parentId" | "notes", string>>;

/** Add or edit one academic item (right side panel on desktop, bottom sheet on phones). */
export function AcademicItemSheet({
  institutionId,
  level,
  open,
  onOpenChange,
  item,
  items,
  defaultParentId,
  onSaved,
}: {
  institutionId: string;
  level: AcademicLevel;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** null = add a new item. */
  item: AcademicItem | null;
  items: AcademicItem[];
  defaultParentId?: string;
  onSaved: () => void;
}) {
  const meta = LEVELS[level];
  const parentMeta = meta.parent ? LEVELS[meta.parent] : null;
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [codeTouched, setCodeTouched] = useState(false);
  const [parentId, setParentId] = useState("");
  const [notes, setNotes] = useState("");
  const [status, setStatus] = useState<AcademicItemStatus>("active");
  const [errors, setErrors] = useState<Errors>({});
  const [saving, setSaving] = useState<null | "save" | "another">(null);
  const nameRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setName(item?.name ?? "");
    setCode(item?.code ?? "");
    setCodeTouched(!!item);
    setParentId(item?.parentId ?? defaultParentId ?? "");
    setNotes(item?.notes ?? "");
    setStatus(item?.status ?? "active");
    setErrors({});
  }, [open, item, defaultParentId]);

  const takenCodes = useMemo(() => items.filter((i) => i.level === level && i.id !== item?.id).map((i) => i.code), [items, level, item]);
  const parentOptions = useMemo(() => {
    if (!meta.parent) return [];
    return items
      .filter((i) => i.level === meta.parent && (i.status === "active" || i.id === item?.parentId))
      .sort((a, b) => a.order - b.order || a.name.localeCompare(b.name))
      .map((p) => ({ value: p.id, label: p.status === "archived" ? `${p.name} (archived)` : p.name }));
  }, [items, meta.parent, item]);

  const onName = (v: string) => {
    setName(v);
    if (!codeTouched) setCode(suggestCode(v, takenCodes));
    if (errors.name) setErrors((e) => ({ ...e, name: undefined }));
  };

  const save = async (another: boolean) => {
    const e: Errors = {};
    if (!name.trim()) e.name = `Give the ${meta.singular} a name`;
    else if (name.trim().length > 120) e.name = "Keep the name under 120 characters";
    if (!code.trim()) e.code = "Add a short code";
    else if (code.trim().length > 20) e.code = "Keep the code under 20 characters";
    if (notes.trim().length > 500) e.notes = "Keep notes under 500 characters";
    if (meta.parentRequired && !parentId) e.parentId = `Choose a ${parentMeta?.singular ?? "parent"}`;
    setErrors(e);
    if (Object.keys(e).length) return;
    setSaving(another ? "another" : "save");
    const body = { name: name.trim(), code: code.trim(), notes: notes.trim() || null, ...(meta.parent ? { parentId: parentId || null } : {}) };
    try {
      if (item) {
        await academicApi.update(institutionId, item.id, body);
        if (status !== item.status) await (status === "archived" ? academicApi.archive(institutionId, item.id) : academicApi.restore(institutionId, item.id));
        toast.success(`${body.name} saved`);
      } else {
        await academicApi.create(institutionId, { level, ...body });
        toast.success(`${body.name} added`);
      }
      onSaved();
      if (another && !item) {
        setName("");
        setCode("");
        setCodeTouched(false);
        setNotes("");
        setErrors({});
        requestAnimationFrame(() => nameRef.current?.focus());
      } else onOpenChange(false);
    } catch (x) {
      const b2b = x instanceof B2BApiError ? x : null;
      const field = b2b?.field === "parent" ? "parentId" : b2b?.field;
      if (field && ["name", "code", "parentId", "notes"].includes(field)) setErrors({ [field]: b2b?.message });
      else toast.error(b2b?.message ?? `Couldn't save the ${meta.singular}`);
    } finally {
      setSaving(null);
    }
  };

  const busy = saving !== null;
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className={cn(dash2026Scope, "lg:w-[min(480px,92vw)]")}>
        <SheetHeader className="border-b border-border px-5 py-4 pr-12">
          <SheetTitle>{item ? `Edit ${meta.singular}` : `Add ${meta.singular}`}</SheetTitle>
          <SheetDescription>{meta.help}</SheetDescription>
        </SheetHeader>
        <form
          noValidate
          className="flex min-h-0 flex-1 flex-col"
          onSubmit={(ev) => {
            ev.preventDefault();
            void save(false);
          }}
        >
          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-5">
            {parentMeta ? (
              <SelectField
                label={titleCase(parentMeta.singular)}
                required={meta.parentRequired}
                value={parentId}
                onChange={(v) => {
                  setParentId(v);
                  setErrors((e) => ({ ...e, parentId: undefined }));
                }}
                options={parentOptions}
                emptyLabel={meta.parentRequired ? undefined : `Every ${parentMeta.singular}`}
                placeholder={parentOptions.length ? `Choose a ${parentMeta.singular}` : `Add a ${parentMeta.singular} first`}
                error={errors.parentId}
                hint={meta.parentRequired ? undefined : `Leave as “Every ${parentMeta.singular}” if it applies to all.`}
                disabled={!parentOptions.length}
              />
            ) : null}
            <Field label="Name" required error={errors.name}>
              {({ id, describedBy, invalid }) => (
                <input
                  ref={nameRef}
                  id={id}
                  value={name}
                  onChange={(e) => onName(e.target.value)}
                  placeholder={meta.placeholder}
                  aria-describedby={describedBy}
                  aria-invalid={invalid}
                  aria-required
                  autoComplete="off"
                  className={controlClass}
                />
              )}
            </Field>
            <Field label="Short code" required error={errors.code} hint="Used in CSV files and reports">
              {({ id, describedBy, invalid }) => (
                <input
                  id={id}
                  value={code}
                  onChange={(e) => {
                    setCode(e.target.value);
                    setCodeTouched(true);
                    if (errors.code) setErrors((x) => ({ ...x, code: undefined }));
                  }}
                  aria-describedby={describedBy}
                  aria-invalid={invalid}
                  aria-required
                  autoComplete="off"
                  spellCheck={false}
                  className={cn(controlClass, "font-mono")}
                />
              )}
            </Field>
            <TextAreaField label="Notes" value={notes} onChange={setNotes} rows={3} placeholder="Optional. Only staff see this." error={errors.notes} />
            {item ? (
              <fieldset className="space-y-1.5">
                <legend className="text-[13px] font-medium text-foreground">Status</legend>
                <div role="radiogroup" aria-label="Status" className="inline-flex rounded-xl border border-border bg-background p-1">
                  {(["active", "archived"] as const).map((s) => (
                    <button
                      key={s}
                      type="button"
                      role="radio"
                      aria-checked={status === s}
                      onClick={() => setStatus(s)}
                      className={cn(
                        "h-9 rounded-lg px-4 text-[13.5px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        status === s ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground",
                      )}
                    >
                      {s === "active" ? "Active" : "Archived"}
                    </button>
                  ))}
                </div>
                {status === "archived" && item.status === "active" && inUse(item) ? (
                  <p className="text-[12px] text-muted-foreground">
                    Used by {item.usage.students.toLocaleString("en-IN")} students and {item.usage.batches} batches. They keep the name; it just won&apos;t be offered for new batches.
                  </p>
                ) : null}
              </fieldset>
            ) : null}
            {meta.next && !item ? (
              <p className="flex gap-2 rounded-xl border border-primary/20 bg-primary/5 px-3.5 py-3 text-[13px] text-foreground">
                <Info className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
                <span>{meta.next}</span>
              </p>
            ) : null}
          </div>
          <div className="flex flex-col-reverse gap-2 border-t border-border px-5 py-4 sm:flex-row sm:justify-end">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
              Cancel
            </Button>
            {!item ? (
              <Button type="button" variant="outline" onClick={() => void save(true)} disabled={busy}>
                {saving === "another" ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
                Save &amp; add another
              </Button>
            ) : null}
            <Button type="submit" disabled={busy}>
              {saving === "save" ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
              Save
            </Button>
          </div>
        </form>
      </SheetContent>
    </Sheet>
  );
}

const titleCase = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
