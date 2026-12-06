"use client";

import { useEffect, useState } from "react";
import { Loader2, Plus, Save, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { B2BApiError, rosterApi, type AcademicConfig } from "@/lib/b2b/api";
import { cn } from "@/lib/utils";
import { SectionCard } from "./layout";
import { ErrorState, SkeletonRows } from "./states";
import { controlClass } from "./form";

const LISTS: { key: keyof AcademicConfig; title: string; placeholder: string; help: string }[] = [
  { key: "departments", title: "Departments / branches", placeholder: "Computer Science", help: "Reports and filters group by these." },
  { key: "degrees", title: "Degrees / programmes", placeholder: "B.Tech", help: "e.g. B.Tech, M.Tech, MBA, BCA." },
  { key: "specialisations", title: "Specialisations", placeholder: "Data Science", help: "Optional." },
  { key: "sections", title: "Sections", placeholder: "A", help: "Optional." },
];

/** The institute's academic picklists, offered when creating batches. */
export function AcademicStructure({ institutionId, canEdit }: { institutionId: string; canEdit: boolean }) {
  const [saved, setSaved] = useState<AcademicConfig | null>(null);
  const [draft, setDraft] = useState<AcademicConfig | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const load = () => {
    setError(null);
    rosterApi
      .academicConfig(institutionId)
      .then((c) => {
        setSaved(c);
        setDraft(c);
      })
      .catch((e) => setError(e instanceof B2BApiError ? e.message : "Couldn't load"));
  };
  useEffect(load, [institutionId]);

  if (error) return <SectionCard><ErrorState message={error} onRetry={load} /></SectionCard>;
  if (!draft || !saved) return <SectionCard><SkeletonRows rows={4} /></SectionCard>;
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved);

  const save = async () => {
    setSaving(true);
    try {
      const next = await rosterApi.updateAcademicConfig(institutionId, draft);
      setSaved(next);
      setDraft(next);
      toast.success("Academic structure saved");
    } catch (e) {
      toast.error(e instanceof B2BApiError ? e.message : "Couldn't save");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-2">
        {LISTS.map((l) => (
          <SectionCard key={l.key} title={l.title} description={l.help}>
            <ListEditor values={draft[l.key]} placeholder={l.placeholder} label={l.title} disabled={!canEdit} onChange={(v) => setDraft({ ...draft, [l.key]: v })} />
          </SectionCard>
        ))}
      </div>
      {canEdit ? (
        <div className="flex justify-end gap-2">
          <Button variant="outline" disabled={!dirty || saving} onClick={() => setDraft(saved)}>
            Discard changes
          </Button>
          <Button disabled={!dirty || saving} onClick={() => void save()}>
            {saving ? <Loader2 className="mr-2 size-4 animate-spin" aria-hidden /> : <Save className="mr-2 size-4" aria-hidden />}
            Save
          </Button>
        </div>
      ) : (
        <p className="text-[13px] text-muted-foreground">Only staff who manage batches can change these lists.</p>
      )}
    </div>
  );
}

function ListEditor({ values, onChange, placeholder, label, disabled }: { values: string[]; onChange: (v: string[]) => void; placeholder: string; label: string; disabled?: boolean }) {
  const [text, setText] = useState("");
  const add = () => {
    const parts = text.split(/[,\n]/).map((s) => s.trim().replace(/\s+/g, " ")).filter(Boolean);
    const lower = new Set(values.map((v) => v.toLowerCase()));
    const fresh = parts.filter((p) => !lower.has(p.toLowerCase()) && p.length <= 80);
    if (fresh.length) onChange([...values, ...fresh]);
    setText("");
  };
  return (
    <div className="space-y-3">
      <ul className="flex flex-wrap gap-2" aria-label={label}>
        {values.length ? (
          values.map((v) => (
            <li key={v} className="inline-flex items-center gap-1 rounded-full border border-border bg-muted/40 py-1 pl-3 pr-1 text-[13px] text-foreground">
              {v}
              {disabled ? null : (
                <button type="button" onClick={() => onChange(values.filter((x) => x !== v))} aria-label={`Remove ${v}`} className="grid size-6 place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground">
                  <X className="size-3.5" aria-hidden />
                </button>
              )}
            </li>
          ))
        ) : (
          <li className="text-[13px] text-muted-foreground">None yet.</li>
        )}
      </ul>
      {disabled ? null : (
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            add();
          }}
        >
          <input value={text} onChange={(e) => setText(e.target.value)} placeholder={`Add, e.g. ${placeholder}`} aria-label={`Add to ${label}`} className={cn(controlClass, "h-10 flex-1")} />
          <Button type="submit" variant="outline" disabled={!text.trim()}>
            <Plus className="mr-1 size-4" aria-hidden />
            Add
          </Button>
        </form>
      )}
    </div>
  );
}
