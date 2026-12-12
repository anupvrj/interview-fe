/**
 * Resume editor UI tokens — aligned with dashboard Vuexy theme (purple glow, tinted cards).
 */
import { cn } from "@/lib/utils";
import { appPrimaryButton } from "@/lib/app-theme";

export const resumeEditorPage =
  "flex h-full min-h-0 flex-col overflow-hidden bg-background text-foreground";

export const resumeEditorTabsRow =
  "border-b border-border/60 bg-gradient-to-r from-[#7367F0]/[0.05] via-card to-[#7367F0]/[0.08]";

export const resumeEditorTabBase =
  "flex-1 px-4 py-3 text-sm font-medium transition-all";

export const resumeEditorTabActive =
  "relative bg-card font-semibold text-[#7367F0] dark:text-[#a59cf7] after:absolute after:bottom-0 after:left-4 after:right-4 after:h-0.5 after:rounded-full after:bg-[#7367F0] after:shadow-[0_0_10px_rgba(115,103,240,0.45)]";

export const resumeEditorTabInactive =
  "text-muted-foreground hover:bg-muted/40 hover:text-foreground";

export const resumeEditorFormArea = "space-y-4 p-4 sm:p-6";

export const resumeSaveButton = cn(
  appPrimaryButton,
  "shadow-sm hover:shadow-[0_2px_10px_rgba(115,103,240,0.35)]",
);

export const resumePreviewZoomHeader =
  "sticky top-0 z-20 flex items-center justify-between gap-2 bg-header/95 py-2 shadow-sm backdrop-blur-md";

export const resumePreviewZoomHeaderDesktop =
  "border-b border-border/60 px-3 sm:px-4";

export const resumePreviewZoomHeaderMobile =
  "mx-4 mb-4 overflow-hidden rounded-xl border border-border/60 px-3 shadow-header";
