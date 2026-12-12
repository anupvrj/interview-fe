"use client";

import { track } from "@/lib/analytics/productEvents";
import { useEffect, useState } from "react";
import { Download, FileText, FileType, Loader2, Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";

type Format = "pdf" | "docx" | "txt";
const FORMATS: Array<{ id: Format; label: string; note: string; action: string; badge?: string; icon: typeof FileText }> = [
  { id: "pdf", label: "PDF", badge: "Best for ATS", note: "Best for applying. Looks the same everywhere.", action: "Download PDF", icon: FileText },
  {
    id: "docx",
    label: "Word (.docx), free",
    note: "If a company asks for Word, or you want to edit it elsewhere. Keeps your design.",
    action: "Download Word",
    icon: FileType,
  },
  { id: "txt", label: "Plain text (.txt)", note: "For pasting into online application forms.", action: "Download TXT", icon: FileText },
];

/** Download with a chosen file name: PDF, Word or plain text (the text an ATS reads). One button downloads the pick. */
export function DownloadDialog({
  open,
  onOpenChange,
  defaultName,
  downloadingPdf,
  onPdf,
  onTxt,
  onDocx,
  onCoverLetter,
}: {
  /** "Write a cover letter" from this resume. */
  onCoverLetter?: () => void;
  /** Word copy, free for everyone. */
  onDocx?: (name: string) => Promise<void>;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Without extension. */
  defaultName: string;
  downloadingPdf: boolean;
  onPdf: (name: string) => void;
  onTxt: (name: string) => Promise<void>;
}) {
  const [name, setName] = useState(defaultName);
  const [format, setFormat] = useState<Format>("pdf");
  const [busy, setBusy] = useState(false);
  const [docxError, setDocxError] = useState(false);
  useEffect(() => {
    if (open) {
      setName(defaultName);
      setFormat("pdf");
      setDocxError(false);
    }
  }, [open, defaultName]);
  const clean = name.replace(/\.(pdf|txt|docx)$/i, "").trim() || defaultName;
  const choices = FORMATS.filter((f) => f.id !== "docx" || onDocx);
  const chosen = choices.find((f) => f.id === format) ?? choices[0];
  const working = busy || (format === "pdf" && downloadingPdf);

  const download = async () => {
    track("resume_downloaded", { format, surface: "editor" });
    if (format === "pdf") return onPdf(clean);
    setBusy(true);
    setDocxError(false);
    try {
      if (format === "txt") await onTxt(clean);
      else await onDocx?.(clean);
    } catch {
      if (format === "docx") setDocxError(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92dvh] w-[calc(100vw-1.5rem)] max-w-md overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Download your resume</DialogTitle>
          <DialogDescription>Pick a file name recruiters will recognise, like “Priya Raghavan - Backend Engineer - Razorpay”.</DialogDescription>
        </DialogHeader>
        <div role="radiogroup" aria-label="File type" className="space-y-2">
          {choices.map((f) => (
            <button
              key={f.id}
              type="button"
              role="radio"
              aria-checked={format === f.id}
              onClick={() => setFormat(f.id)}
              className={cn(
                "flex w-full items-start gap-3 rounded-xl border p-3 text-left transition-colors",
                format === f.id ? "border-primary bg-primary/5" : "border-border hover:border-primary/50",
              )}
            >
              <f.icon className={cn("mt-0.5 h-4 w-4 shrink-0", format === f.id ? "text-primary" : "text-muted-foreground")} aria-hidden />
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-2 text-sm font-semibold text-foreground">
                  {f.label}
                  {f.badge ? (
                    <span className="rounded-full bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">{f.badge}</span>
                  ) : null}
                </span>
                <span className="mt-0.5 block text-xs text-muted-foreground">{f.note}</span>
              </span>
            </button>
          ))}
        </div>
        <label className="mt-1 block text-xs font-semibold text-muted-foreground" htmlFor="resume-file-name">
          File name
        </label>
        <div className="flex items-center gap-1.5">
          <input
            id="resume-file-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="min-w-0 flex-1 rounded-md border border-border bg-background px-3 py-2 text-sm outline-none focus:border-primary"
          />
          <span className="text-sm text-muted-foreground">.{chosen.id}</span>
        </div>
        <p className="text-[11px] text-muted-foreground">Letters, numbers, spaces and dashes work best; characters like / : * ? are removed.</p>
        {docxError && <p className="text-[12px] text-destructive">Couldn&apos;t make the Word file. Please try again.</p>}
        <div className="mt-1 flex flex-col-reverse gap-2 sm:flex-row sm:items-center">
          {onCoverLetter ? (
            <Button type="button" variant="ghost" className="h-10 sm:mr-auto" onClick={onCoverLetter}>
              <Sparkles className="h-4 w-4" /> Write a cover letter too
            </Button>
          ) : null}
          <Button type="button" className="h-10 sm:ml-auto" disabled={working} onClick={() => void download()}>
            {working ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
            {chosen.action}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
