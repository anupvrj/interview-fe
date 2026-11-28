"use client";

import { useState } from "react";
import { Download, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { B2BApiError } from "@/lib/b2b/api";

/**
 * "Export CSV" for any institute list or report. `run` downloads the file (same filters as the
 * screen); the toast says how many rows were exported and warns when the export was capped.
 */
export function ExportButton({ run, label = "Export CSV", disabled, className }: { run: () => Promise<{ rows: number; truncated: boolean }>; label?: string; disabled?: boolean; className?: string }) {
  const [busy, setBusy] = useState(false);
  const click = async () => {
    setBusy(true);
    try {
      const { rows, truncated } = await run();
      if (truncated) toast.warning(`Exported the first ${rows.toLocaleString()} rows. Narrow the filters to export the rest.`);
      else toast.success(rows ? `Exported ${rows.toLocaleString()} ${rows === 1 ? "row" : "rows"}` : "Exported (no rows match these filters)");
    } catch (e) {
      toast.error(e instanceof B2BApiError ? e.message : "The export failed. Please try again.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <Button type="button" variant="outline" className={className} onClick={() => void click()} disabled={busy || disabled}>
      {busy ? <Loader2 className="mr-2 size-4 animate-spin" aria-hidden /> : <Download className="mr-2 size-4" aria-hidden />}
      {label}
    </Button>
  );
}
