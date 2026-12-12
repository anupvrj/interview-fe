import { Resume, ResumeTemplate } from "@/lib/api";
import { getExtendedTemplate } from "@/lib/templateConfigs";

export type SectionColumn = "left" | "right";

export interface SectionWithColumn {
  id: string;
  type: string;
  title: string;
  visible: boolean;
  column?: SectionColumn;
}

function isListedInColumn(
  list: string[] | undefined,
  section: Pick<SectionWithColumn, "id" | "type">,
): boolean {
  if (!list?.length) return false;
  return list.includes(section.id) || list.includes(section.type);
}

/**
 * Resolve which column a section belongs to for double-column layouts.
 */
export function resolveSectionColumn(
  section: SectionWithColumn,
  options: {
    layoutType?: "single" | "double";
    template?: ResumeTemplate | null;
    visibleSections?: SectionWithColumn[];
  } = {},
): SectionColumn | undefined {
  if (options.layoutType !== "double" || section.type === "personalInfo") {
    return undefined;
  }

  if (section.column === "left" || section.column === "right") {
    return section.column;
  }

  if (options.template) {
    const extended = getExtendedTemplate(options.template);
    const columnAssignment = extended?.rendering?.layout?.columnAssignment;

    if (
      columnAssignment &&
      (columnAssignment.left?.length || columnAssignment.right?.length)
    ) {
      if (isListedInColumn(columnAssignment.left, section)) return "left";
      if (isListedInColumn(columnAssignment.right, section)) return "right";
      return "left";
    }
  }

  const visibleBody = (options.visibleSections || []).filter(
    (item) => item.visible && item.type !== "personalInfo",
  );
  const index = visibleBody.findIndex((item) => item.id === section.id);
  if (index >= 0) {
    return index % 2 === 0 ? "left" : "right";
  }

  return "left";
}

export function toSectionOrderPayload(
  sections: SectionWithColumn[],
): NonNullable<Resume["sectionOrder"]> {
  return sections.map((section) => ({
    id: section.id,
    type: section.type,
    title: section.title,
    visible: section.visible,
    ...(section.column ? { column: section.column } : {}),
  }));
}

export function isListedInTemplateColumnAssignment(
  list: string[] | undefined,
  section: Pick<SectionWithColumn, "id" | "type">,
): boolean {
  return isListedInColumn(list, section);
}
