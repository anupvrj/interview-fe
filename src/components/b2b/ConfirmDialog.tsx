"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { cn } from "@/lib/utils";
import { dash2026Scope } from "@/components/dashboard-2026/ui";
import { controlClass } from "./form";

/**
 * Confirmation for destructive or high-impact actions. States the consequence; for irreversible
 * actions pass `confirmText` and the user must type it before the button enables.
 */
export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  destructive,
  confirmText,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: React.ReactNode;
  confirmLabel?: string;
  /** Text on the button that closes without acting (e.g. "Keep it"). */
  cancelLabel?: string;
  destructive?: boolean;
  confirmText?: string;
  onConfirm: () => Promise<void> | void;
}) {
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const blocked = !!confirmText && typed.trim() !== confirmText;
  return (
    <AlertDialog
      open={open}
      onOpenChange={(o) => {
        if (!o) setTyped("");
        onOpenChange(o);
      }}
    >
      <AlertDialogContent className={cn(dash2026Scope, "max-h-[90dvh] overflow-y-auto rounded-[22px] max-sm:w-[calc(100%-2rem)]")}>
        <AlertDialogHeader className="text-left">
          <AlertDialogTitle className="text-[18px] font-bold tracking-tight">{title}</AlertDialogTitle>
          <AlertDialogDescription asChild>
            <div className="text-[13.5px] leading-relaxed text-muted-foreground">{description}</div>
          </AlertDialogDescription>
        </AlertDialogHeader>
        {confirmText ? (
          <label className="block text-[13px] text-foreground">
            Type <span className="font-mono font-semibold">{confirmText}</span> to confirm
            <input value={typed} onChange={(e) => setTyped(e.target.value)} className={cn(controlClass, "mt-1.5")} autoComplete="off" />
          </label>
        ) : null}
        <AlertDialogFooter className="gap-2 max-sm:flex-col-reverse">
          <AlertDialogCancel className="h-11 rounded-xl max-sm:w-full">{cancelLabel}</AlertDialogCancel>
          <AlertDialogAction
            disabled={blocked || busy}
            variant={destructive ? "destructive" : "default"}
            className="h-11 rounded-xl max-sm:w-full"
            onClick={async (e) => {
              e.preventDefault();
              setBusy(true);
              try {
                await onConfirm();
                onOpenChange(false);
                setTyped("");
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy ? <Loader2 className="mr-2 size-4 animate-spin" aria-hidden /> : null}
            {confirmLabel}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
