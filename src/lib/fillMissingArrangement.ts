import type { Resume } from "@/lib/api";
import type { ApplyResumeTemplateResult, ResumeLayoutConfig } from "@/lib/applyResumeTemplate";

type Arrangement = Pick<Resume, "layout" | "sectionOrder">;

/** The layout the server gives every new resume, whatever its design. */
function isServerDefault(layout: NonNullable<Resume["layout"]>): boolean {
  const { type, columnWidths, padding } = layout;
  return (
    type === "single" &&
    columnWidths?.left === 60 &&
    columnWidths?.right === 40 &&
    !!padding &&
    [padding.top, padding.bottom, padding.left, padding.right].every((side) => side === 8)
  );
}

/**
 * Opening a resume: what its saved arrangement lacks, taken from its design. The user's own
 * section order, margins and column widths are never replaced.
 */
export function fillMissingArrangement(
  saved: Arrangement,
  design: Pick<ApplyResumeTemplateResult, "layout" | "sectionOrder"> & { templateId?: string },
): Arrangement & { changed: boolean } {
  let { layout, sectionOrder } = saved;
  let changed = false;

  // One column or two comes with the design (there is no setting for it), so a mismatch means
  // the resume was saved without its design's layout.
  if (layout?.type !== design.layout.type) {
    const untouched = !layout || isServerDefault(layout);
    layout = {
      ...design.layout,
      ...layout,
      ...(untouched ? design.layout : {}),
      // Widths only mean something in two columns: a one-column resume's were never chosen.
      columnWidths: layout?.type === "double" ? layout.columnWidths : design.layout.columnWidths,
      type: design.layout.type,
    } as ResumeLayoutConfig;
    if (!sectionOrder?.length) sectionOrder = design.sectionOrder;
    changed = true;
  }

  // Mercury's wide sides, on a resume the editor hasn't saved yet (its saves add more keys).
  if (design.templateId === "mercury" && layout && isServerDefault(layout) && Object.keys(layout).length === 3) {
    layout = { ...layout, padding: { ...layout.padding!, left: 20, right: 20 } };
    changed = true;
  }

  // Two columns: a section without one (e.g. just added) goes where the design puts its kind.
  const missing = (sectionOrder ?? []).some((s) => s.type !== "personalInfo" && s.visible !== false && !s.column);
  if (layout?.type === "double" && missing) {
    sectionOrder = (sectionOrder ?? []).map((section) => {
      if (section.type === "personalInfo" || section.column) return section;
      const match =
        design.sectionOrder.find((s) => s.id === section.id) ?? design.sectionOrder.find((s) => s.type === section.type);
      return { ...section, column: match?.column ?? "left" };
    });
    changed = true;
  }

  return { layout, sectionOrder, changed };
}
