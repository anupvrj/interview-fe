"use client";

import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, Copy, History, Loader2, RotateCcw } from "lucide-react";
import { Resume, ResumeTemplate, resumeApi } from "@/lib/api";
import { PaginatedPreview } from "@/components/PaginatedPreview";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { cssRegistry } from "@/lib/templateLoader";
import { versionIsEmpty } from "@/lib/versionIsEmpty";
import { CanvasEditProvider } from "./CanvasEditContext";

type VersionRow = { versionId: string; title: string; templateId: string; createdAt: string };

function dayLabel(date: Date): string {
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  if (date.toDateString() === today.toDateString()) return "Today";
  if (date.toDateString() === yesterday.toDateString()) return "Yesterday";
  return date.toLocaleDateString([], { day: "numeric", month: "short", year: "numeric" });
}

/** A new resume's first saves have nothing in them yet: not worth listing. (Rows: newest first.) */
async function withoutEmptyStart(resumeId: string, rows: VersionRow[]): Promise<VersionRow[]> {
  const kept = [...rows];
  for (let i = 0; i < 5 && kept.length; i++) {
    const oldest = await resumeApi.getVersion(resumeId, kept[kept.length - 1].versionId).catch(() => null);
    if (!oldest || !versionIsEmpty(oldest)) break;
    kept.pop();
  }
  return kept;
}

/** Full-screen version history: pick a saved version, preview it, restore it or copy it. */
export function VersionHistoryDialog({
  open,
  onOpenChange,
  resume,
  template,
  onRestored,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  resume: Resume;
  template: ResumeTemplate;
  /** In-place restore → the restored resume; copy → navigate to the new one. */
  onRestored: (restored: Resume, asCopy: boolean) => void;
}) {
  const [versions, setVersions] = useState<VersionRow[] | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selected, setSelected] = useState<Awaited<ReturnType<typeof resumeApi.getVersion>> | null>(null);
  const [busy, setBusy] = useState<"restore" | "copy" | null>(null);
  const [error, setError] = useState<{ text: string; retry?: "list" | "version" } | null>(null);
  const [listTry, setListTry] = useState(0);
  const [versionTry, setVersionTry] = useState(0);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setVersions(null);
    setSelectedId(null);
    setSelected(null);
    setError(null);
    resumeApi
      .listVersions(resume.resumeId)
      .then((rows) => withoutEmptyStart(resume.resumeId, rows))
      .then((rows) => {
        if (cancelled) return;
        setVersions(rows);
        setSelectedId(rows[0]?.versionId ?? null);
      })
      .catch(() => {
        if (!cancelled) setError({ text: "Couldn't load the history.", retry: "list" });
      });
    return () => {
      cancelled = true;
    };
  }, [open, resume.resumeId, listTry]);

  useEffect(() => {
    if (!open || !selectedId) return;
    let cancelled = false;
    setSelected(null);
    setError(null);
    resumeApi
      .getVersion(resume.resumeId, selectedId)
      .then((version) => {
        if (!cancelled) setSelected(version);
      })
      .catch(() => {
        if (!cancelled) setError({ text: "Couldn't load that version.", retry: "version" });
      });
    return () => {
      cancelled = true;
    };
  }, [open, selectedId, resume.resumeId, versionTry]);

  // A version saved on another design previews in THAT design (its CSS and renderer).
  const [versionTemplate, setVersionTemplate] = useState<ResumeTemplate | null>(null);
  const versionTemplateId = selected?.templateId;
  useEffect(() => {
    if (!open) return;
    if (!versionTemplateId || versionTemplateId === template.id) {
      setVersionTemplate(null);
      void cssRegistry.loadTemplateCSS(template.id);
      return;
    }
    let cancelled = false;
    void (async () => {
      const list = await resumeApi.getTemplates();
      const match = list.find((t) => t.id === versionTemplateId);
      if (cancelled) return;
      if (!match) throw new Error("No such design");
      await cssRegistry.loadTemplateCSS(match.id);
      if (!cancelled) setVersionTemplate(match);
    })().catch(() => {
      if (!cancelled) setError({ text: "Couldn't show that version's design.", retry: "version" });
    });
    return () => {
      cancelled = true;
    };
  }, [open, versionTemplateId, template.id]);
  // The registry holds one design's CSS at a time: give the editor its own back on close.
  useEffect(() => {
    if (!open) void cssRegistry.loadTemplateCSS(template.id);
  }, [open, template.id]);

  const groups = useMemo(() => {
    const map = new Map<string, VersionRow[]>();
    for (const v of versions ?? []) {
      const label = dayLabel(new Date(v.createdAt));
      map.set(label, [...(map.get(label) ?? []), v]);
    }
    return [...map.entries()];
  }, [versions]);

  const previewResume = useMemo<Resume | null>(
    () =>
      selected
        ? ({
            ...resume,
            content: selected.content,
            profileSummary: selected.profileSummary,
            sectionOrder: selected.sectionOrder,
            layout: selected.layout ?? resume.layout,
            templateId: selected.templateId || resume.templateId,
          } as Resume)
        : null,
    [selected, resume],
  );

  const restore = async (asCopy: boolean) => {
    if (!selectedId) return;
    setBusy(asCopy ? "copy" : "restore");
    setError(null);
    try {
      const restored = await resumeApi.restoreVersion(resume.resumeId, selectedId, asCopy);
      onRestored(restored, asCopy);
      onOpenChange(false);
    } catch {
      setError({ text: "Restore failed. Your resume was not changed." });
    } finally {
      setBusy(null);
    }
  };

  const time = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="fixed left-auto right-0 top-0 flex h-[100dvh] max-h-[100dvh] w-full max-w-[min(100vw,980px)] translate-x-0 translate-y-0 flex-col gap-0 rounded-none border-0 border-l p-0 shadow-2xl sm:rounded-l-2xl [&>button]:hidden">
        <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-border bg-background px-3 py-2 md:px-4">
          <Button type="button" variant="ghost" size="icon" className="h-8 w-8" onClick={() => onOpenChange(false)} aria-label="Back to editor">
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <DialogTitle className="flex items-center gap-2 text-sm font-semibold">
            <History className="h-4 w-4 text-primary" />
            Versions
          </DialogTitle>
          <div className="ml-auto flex gap-2">
            <Button type="button" size="sm" variant="outline" disabled={!selectedId || busy !== null} onClick={() => void restore(true)}>
              {busy === "copy" ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <Copy className="mr-1.5 h-3.5 w-3.5" />}
              Open as a new resume
            </Button>
            <Button type="button" size="sm" disabled={!selectedId || busy !== null} onClick={() => void restore(false)}>
              {busy === "restore" ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <RotateCcw className="mr-1.5 h-3.5 w-3.5" />}
              Use this version
            </Button>
          </div>
        </div>
        <div className="flex min-h-0 flex-1 flex-col-reverse md:flex-row-reverse">
          <aside className="max-h-48 shrink-0 overflow-y-auto border-t border-border bg-background md:max-h-none md:w-60 md:border-l md:border-t-0">
            {error ? (
              <div role="alert" className="p-4">
                <p className="text-sm text-red-600">{error.text}</p>
                {error.retry ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="mt-2"
                    onClick={() => (error.retry === "list" ? setListTry((n) => n + 1) : setVersionTry((n) => n + 1))}
                  >
                    Try again
                  </Button>
                ) : null}
              </div>
            ) : null}
            {versions === null && !error ? (
              <div className="flex justify-center p-6">
                <Loader2 className="h-5 w-5 animate-spin text-primary" />
              </div>
            ) : null}
            {versions && versions.length === 0 ? (
              <p className="p-4 text-sm text-muted-foreground">
                Nothing saved yet. We keep a version of your resume every 10 minutes while you work.
              </p>
            ) : null}
            {groups.map(([label, rows]) => (
              <div key={label}>
                <p className="px-4 pb-1 pt-3 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  {label}
                </p>
                {rows.map((v) => (
                  <button
                    key={v.versionId}
                    type="button"
                    onClick={() => setSelectedId(v.versionId)}
                    className={cn(
                      "relative flex w-full items-center gap-3 py-2 pl-8 pr-4 text-left text-sm",
                      selectedId === v.versionId ? "font-semibold text-primary" : "text-foreground hover:bg-muted",
                    )}
                  >
                    <span className="absolute left-[18px] top-0 h-full w-px bg-border" aria-hidden />
                    <span
                      className={cn(
                        "absolute left-[14px] h-[9px] w-[9px] rounded-full border-2",
                        selectedId === v.versionId ? "border-primary bg-primary" : "border-muted-foreground/50 bg-background",
                      )}
                      aria-hidden
                    />
                    Saved at {time(v.createdAt)}
                    {v.templateId && v.templateId !== resume.templateId ? (
                      <span className="truncate text-[11px] font-normal text-muted-foreground">· {v.templateId}</span>
                    ) : null}
                  </button>
                ))}
              </div>
            ))}
          </aside>
          <div className="rx-canvas-scroll min-h-0 flex-1 overflow-auto p-2 md:p-8">
            {previewResume && (!versionTemplateId || versionTemplateId === template.id || versionTemplate?.id === versionTemplateId) ? (
              <div className="mx-auto w-fit [zoom:0.4] sm:[zoom:0.6] lg:[zoom:0.75] xl:[zoom:0.9]">
                <CanvasEditProvider value={null}>
                  <PaginatedPreview
                    key={selectedId ?? "none"}
                    resume={previewResume}
                    template={versionTemplate ?? template}
                    sections={previewResume.sectionOrder ?? undefined}
                    layout={previewResume.layout}
                  />
                </CanvasEditProvider>
              </div>
            ) : selectedId && !error ? (
              <div className="flex h-full items-center justify-center">
                <Loader2 className="h-6 w-6 animate-spin text-white" />
              </div>
            ) : null}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
