"use client";

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ResumePreview } from "@/components/ResumePreview";
import { resumeApi, type Resume, type ResumeTemplate } from "@/lib/api";

/**
 * Staff / super-admin read-only view of a candidate's resume.
 *
 * Renders the candidate's actual designed resume (its template, layout and styling)
 * via the shared {@link ResumePreview} — the same renderer the resume editor uses —
 * rather than a hand-built text summary. `resume` is the lean document returned by
 * `adminApi.getResumeForAdmin` (content, templateId, sectionOrder, layout). The
 * template design is resolved client-side from its id.
 */
export function AdminResumePreviewDialog({
  open,
  loading,
  resume,
  onOpenChange,
}: {
  open: boolean;
  loading: boolean;
  resume: (Resume & Record<string, unknown>) | null;
  onOpenChange: (open: boolean) => void;
}) {
  const templateId = resume?.templateId ?? null;
  const [template, setTemplate] = useState<ResumeTemplate | null>(null);
  const [templateLoading, setTemplateLoading] = useState(false);

  useEffect(() => {
    if (!templateId) {
      setTemplate(null);
      return;
    }
    let cancelled = false;
    setTemplateLoading(true);
    resumeApi
      .getTemplates()
      .then((list) => {
        if (!cancelled) setTemplate(list.find((t) => t.id === templateId) ?? null);
      })
      .catch(() => {
        if (!cancelled) setTemplate(null);
      })
      .finally(() => {
        if (!cancelled) setTemplateLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [templateId]);

  const showLoading = loading || (!!resume && templateLoading && !template);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex h-[85vh] max-h-[85vh] w-[calc(100vw-2rem)] max-w-3xl flex-col gap-0 overflow-hidden p-0 sm:max-w-3xl">
        <DialogHeader className="border-b px-6 py-4">
          <DialogTitle className="truncate">{resume?.title ?? "Resume"}</DialogTitle>
          <DialogDescription>Read-only preview</DialogDescription>
        </DialogHeader>
        <div className="min-h-0 flex-1">
          {showLoading ? (
            <div className="flex h-full items-center justify-center">
              <Loader2 className="h-8 w-8 animate-spin text-primary" />
            </div>
          ) : resume && template ? (
            <ResumePreview
              resume={resume as Resume}
              template={template}
              sections={(resume.sectionOrder as never) ?? undefined}
              layout={(resume.layout as never) ?? undefined}
              compact
            />
          ) : resume ? (
            <div className="flex h-full items-center justify-center p-6 text-center text-sm text-muted-foreground">
              This resume&apos;s design could not be loaded.
            </div>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}
