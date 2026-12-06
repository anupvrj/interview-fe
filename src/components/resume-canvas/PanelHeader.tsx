"use client";

import type { ReactNode } from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";

/** The one header every editor side panel uses: title, optional help, one close. */
export function PanelHeader({ title, help, onClose }: { title: ReactNode; help?: ReactNode; onClose: () => void }) {
  return (
    <div className="flex shrink-0 items-center gap-2 border-b border-border px-4 py-3">
      <h3 className="min-w-0 flex-1 truncate text-sm font-semibold text-foreground">{title}</h3>
      {help}
      <Button type="button" variant="ghost" size="icon" className="h-7 w-7" onClick={onClose} aria-label="Close panel">
        <X className="h-4 w-4" />
      </Button>
    </div>
  );
}
