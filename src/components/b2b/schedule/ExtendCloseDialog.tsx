"use client";

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { TextField } from "@/components/b2b/form";
import { B2BApiError, scheduleApi, type AssignmentDto } from "@/lib/b2b/api";
import { formatInZone, isoToZonedLocal, validateExtendedClose, zonedLocalToIso } from "@/lib/b2b/scheduleForm";

const DAY_MS = 24 * 60 * 60 * 1000;

/** Gives students more time on a published interview. The closing time can only move later. */
export function ExtendCloseDialog({
  open,
  onOpenChange,
  institutionId,
  assignment,
  timeZone,
  zone,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  institutionId: string;
  assignment: AssignmentDto;
  timeZone: string;
  zone: string;
  onSaved: (dto: AssignmentDto) => void;
}) {
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    // Suggest two more days.
    setValue(isoToZonedLocal(new Date(Date.parse(assignment.closesAt) + 2 * DAY_MS).toISOString(), timeZone));
    setError(null);
  }, [open, assignment.closesAt, timeZone]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const problem = validateExtendedClose(value, assignment, timeZone, new Date());
    if (problem) {
      setError(problem);
      return;
    }
    setBusy(true);
    try {
      const dto = await scheduleApi.update(institutionId, assignment.id, { closesAt: zonedLocalToIso(value, timeZone) ?? "" });
      toast.success("Closing time extended");
      onSaved(dto);
      onOpenChange(false);
    } catch (err) {
      setError(err instanceof B2BApiError ? err.message : "Couldn't extend the closing time");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Extend the closing time</DialogTitle>
          <DialogDescription>
            It now closes {formatInZone(assignment.closesAt, timeZone, true)} ({zone}). Students who haven&apos;t started get more time, including those marked missed. Nothing else changes.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4" noValidate>
          <TextField label="New closing time" required type="datetime-local" value={value} onChange={(v) => {
              setValue(v);
              setError(null);
            }} error={error} hint={`Time in ${zone}. Up to 60 days after it opened.`} />
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={busy} className="max-sm:h-11">
              Cancel
            </Button>
            <Button type="submit" disabled={busy} className="max-sm:h-11">
              {busy ? <Loader2 className="mr-2 size-4 animate-spin" aria-hidden /> : null}
              Extend
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
