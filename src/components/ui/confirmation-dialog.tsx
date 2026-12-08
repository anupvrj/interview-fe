"use client";

import * as React from "react";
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
import { Button } from "@/components/ui/button";
import { AlertTriangle, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

interface ConfirmationDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  confirmText?: string;
  cancelText?: string;
  onConfirm: () => void | Promise<void>;
  variant?: "default" | "destructive";
  isLoading?: boolean;
  icon?: React.ReactNode;
  /** Extra classes on the dialog box (e.g. a page's font scope, since dialogs render in a portal). */
  className?: string;
}

export function ConfirmationDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmText = "Confirm",
  cancelText = "Cancel",
  onConfirm,
  variant = "default",
  isLoading = false,
  icon,
  className,
}: ConfirmationDialogProps) {
  const [isProcessing, setIsProcessing] = React.useState(false);

  const handleConfirm = async () => {
    setIsProcessing(true);
    try {
      await onConfirm();
      onOpenChange(false);
    } catch (error) {
      console.error("Confirmation action failed:", error);
    } finally {
      setIsProcessing(false);
    }
  };

  // Theme colours, no orange gradient: a soft tinted badge (red for destructive, the brand
  // colour otherwise) that reads the same on light and dark.
  const defaultIcon =
    variant === "destructive" ? (
      <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-500/10 text-rose-600 ring-1 ring-rose-500/20 dark:text-rose-400">
        <AlertTriangle className="h-5 w-5" />
      </div>
    ) : (
      <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/10 text-primary ring-1 ring-primary/20">
        <AlertTriangle className="h-5 w-5" />
      </div>
    );

  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent className={cn("rounded-2xl border-border bg-card p-6 shadow-2xl sm:max-w-[420px]", className)}>
        <AlertDialogHeader>
          <div className="flex flex-col items-center text-center">
            {icon !== undefined ? icon : defaultIcon}
            <AlertDialogTitle className="text-lg font-semibold tracking-tight text-foreground">
              {title}
            </AlertDialogTitle>
            <AlertDialogDescription className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
              {description}
            </AlertDialogDescription>
          </div>
        </AlertDialogHeader>
        <AlertDialogFooter className="mt-5 gap-2.5 sm:justify-center max-sm:flex-col-reverse">
          <AlertDialogCancel asChild>
            <Button
              variant="outline"
              disabled={isProcessing || isLoading}
              className="h-10 min-w-[110px] rounded-xl border-border bg-transparent font-medium hover:bg-muted max-sm:w-full"
            >
              {cancelText}
            </Button>
          </AlertDialogCancel>
          <AlertDialogAction
            onClick={(e) => {
              e.preventDefault();
              handleConfirm();
            }}
            asChild
          >
            <Button
              variant={variant === "destructive" ? "destructive" : "default"}
              disabled={isProcessing || isLoading}
              className={cn(
                "h-10 min-w-[110px] rounded-xl font-semibold shadow-sm transition-colors max-sm:w-full",
                variant === "destructive"
                  ? "bg-rose-600 text-white hover:bg-rose-700 dark:bg-rose-600 dark:hover:bg-rose-500"
                  : "bg-primary text-primary-foreground hover:bg-primary/90",
              )}
            >
              {isProcessing || isLoading ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  Working…
                </>
              ) : (
                confirmText
              )}
            </Button>
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

// Hook for easier usage
export function useConfirmationDialog() {
  const [open, setOpen] = React.useState(false);
  const [config, setConfig] = React.useState<Omit<
    ConfirmationDialogProps,
    "open" | "onOpenChange"
  > | null>(null);

  const showDialog = React.useCallback(
    (dialogConfig: Omit<ConfirmationDialogProps, "open" | "onOpenChange">) => {
      setConfig(dialogConfig);
      setOpen(true);
    },
    []
  );

  const Dialog = React.useMemo(() => {
    if (!config) return null;
    return (
      <ConfirmationDialog
        open={open}
        onOpenChange={setOpen}
        {...config}
      />
    );
  }, [config, open]);

  return {
    showDialog,
    Dialog,
  };
}

