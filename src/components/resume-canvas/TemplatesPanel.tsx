"use client";

import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, Check, Eye, Loader2, RotateCcw } from "lucide-react";
import { ResumeTemplate, resumeApi } from "@/lib/api";
import { TemplatePreview } from "@/components/TemplatePreview";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { cn } from "@/lib/utils";

type Filter = "all" | "simple" | "modern" | "creative";
const FILTERS: { id: Filter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "simple", label: "Simple" },
  { id: "modern", label: "Modern" },
  { id: "creative", label: "Creative" },
];

/** Template picker docked beside the page: click a thumbnail, the page re-renders in place. */
export function TemplatesPanel({
  currentTemplateId,
  onSelectTemplate,
  applying,
  onPreview,
}: {
  currentTemplateId: string | undefined;
  onSelectTemplate: (templateId: string) => void | Promise<void>;
  applying: boolean;
  /** Open a full preview of the user's resume in this template. */
  onPreview: (template: ResumeTemplate) => void;
}) {
  const [templates, setTemplates] = useState<ResumeTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [filter, setFilter] = useState<Filter>("all");
  const [attempt, setAttempt] = useState(0);
  /** The tile the user just picked (shows "Applying…" on it). */
  const [picked, setPicked] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setFailed(false);
    resumeApi
      .getSelectableTemplates(currentTemplateId)
      .then((data) => {
        if (!cancelled) setTemplates(data);
      })
      .catch((error) => {
        console.error("Failed to load templates:", error);
        if (!cancelled) setFailed(true);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // Load once per panel open (or retry); the current template only changes the highlight.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt]);
  useEffect(() => {
    if (!applying) setPicked(null);
  }, [applying]);

  const shown = useMemo(() => (filter === "all" ? templates : templates.filter((t) => t.category === filter)), [templates, filter]);
  const currentName = templates.find((t) => t.id === currentTemplateId)?.name;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {currentName ? (
        <p className="shrink-0 px-4 pt-3 text-xs text-muted-foreground">
          Now using <span className="font-semibold text-foreground">{currentName}</span>
        </p>
      ) : null}
      {!failed ? (
        <div className="flex shrink-0 gap-1.5 overflow-x-auto px-4 py-3">
          {FILTERS.map((f) => (
            <Chip key={f.id} selected={filter === f.id} onClick={() => setFilter(f.id)} className="shrink-0 px-3 py-1 font-semibold">
              {f.label}
            </Chip>
          ))}
        </div>
      ) : null}
      <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-6">
        {loading ? (
          <div className="flex h-40 items-center justify-center">
            <Loader2 className="h-6 w-6 animate-spin text-primary" />
          </div>
        ) : failed ? (
          <div role="alert" className="mt-4 rounded-xl border border-border bg-card p-4 text-center">
            <AlertTriangle className="mx-auto h-5 w-5 text-amber-500" aria-hidden />
            <p className="mt-2 text-sm font-semibold text-foreground">Designs didn&apos;t load</p>
            <p className="mt-1 text-xs text-muted-foreground">Check your connection and try again. Your resume is safe.</p>
            <Button type="button" size="sm" variant="outline" className="mt-3" onClick={() => setAttempt((n) => n + 1)}>
              <RotateCcw className="mr-1.5 h-3.5 w-3.5" /> Try again
            </Button>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3">
            {shown.map((template) => {
              const current = template.id === currentTemplateId;
              const busy = applying && picked === template.id;
              return (
                <div
                  key={template.id}
                  className={cn(
                    "group relative overflow-hidden rounded-lg border-2 bg-card p-1.5 transition",
                    current ? "border-primary" : "border-transparent hover:border-primary/40",
                    applying && !busy && "opacity-60",
                  )}
                >
                  {/* The whole tile opens the preview; the buttons show on hover / keyboard focus. */}
                  <button
                    type="button"
                    onClick={() => onPreview(template)}
                    className="block w-full text-left"
                    aria-label={`Preview your resume in ${template.name}`}
                  >
                    <TemplatePreview template={template} isSelected={current} variant="thumb" />
                  </button>
                  {current ? (
                    <span className="absolute left-2.5 top-2.5 inline-flex items-center gap-1 rounded-full bg-primary px-2 py-0.5 text-[10px] font-semibold text-primary-foreground shadow-sm">
                      <Check className="h-3 w-3" aria-hidden /> Current
                    </span>
                  ) : busy ? (
                    <span className="absolute inset-1.5 bottom-8 flex items-center justify-center rounded-md bg-background/70 text-xs font-semibold text-foreground">
                      <Loader2 className="mr-1.5 h-4 w-4 animate-spin text-primary" /> Applying…
                    </span>
                  ) : (
                    <div className="pointer-events-none absolute inset-x-1.5 bottom-8 flex flex-col gap-1 p-2 opacity-0 transition-opacity focus-within:pointer-events-auto focus-within:opacity-100 group-hover:pointer-events-auto group-hover:opacity-100">
                      <Button
                        type="button"
                        size="sm"
                        className="h-7 w-full text-xs shadow-sm"
                        disabled={applying}
                        onClick={() => {
                          setPicked(template.id);
                          void onSelectTemplate(template.id);
                        }}
                        aria-label={`Use the ${template.name} design`}
                      >
                        Use this design
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-7 w-full bg-background/95 text-xs shadow-sm"
                        onClick={() => onPreview(template)}
                        aria-label={`Preview ${template.name}`}
                      >
                        <Eye className="mr-1 h-3.5 w-3.5" /> Preview
                      </Button>
                    </div>
                  )}
                  <p className="mt-1.5 line-clamp-2 px-0.5 text-xs font-semibold leading-snug text-foreground">{template.name}</p>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
