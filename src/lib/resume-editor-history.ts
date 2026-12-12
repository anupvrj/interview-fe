import type { Resume } from "@/lib/api";
import { toSectionOrderPayload } from "@/lib/sectionColumnUtils";

export interface ResumeEditorSection {
  id: string;
  type: string;
  title: string;
  visible: boolean;
  expanded: boolean;
  column?: "left" | "right";
}

export interface ResumeEditorLayout {
  type: "single" | "double";
  columnWidths: { left: number; right: number };
  padding?: { top: number; bottom: number; left: number; right: number };
  fontSize?: {
    heading?: number;
    subheading?: number;
    body?: number;
    small?: number;
    sectionHeader?: number;
  };
  fontFamily?: string;
  dismissedEmptyTrailingPages?: number;
  dateFormat?: string;
  columnWidthsSet?: boolean;
}

/**
 * The parts of a resume undo and redo bring back. Not the score, the ATS report, the job match
 * or what was set aside: those stay as they are now.
 */
const UNDOABLE = ["title", "templateId", "content", "profileSummary", "aiBuildMeta"] as const;

export interface ResumeEditorSnapshot {
  resume: Pick<Resume, (typeof UNDOABLE)[number]>;
  sections: ResumeEditorSection[];
  layout: ResumeEditorLayout;
}

export function cloneResumeEditorSnapshot(
  snapshot: ResumeEditorSnapshot,
): ResumeEditorSnapshot {
  return {
    resume: structuredClone(
      Object.fromEntries(UNDOABLE.map((key) => [key, snapshot.resume[key]])),
    ) as unknown as ResumeEditorSnapshot["resume"],
    sections: structuredClone(snapshot.sections),
    layout: structuredClone(snapshot.layout),
  };
}

/**
 * What `now` has and `then` doesn't have at all (a section an import brought in), emptied. The
 * server merges what it's sent, so leaving these out would bring them back on the next load.
 */
function emptied(now: object | undefined, then: object | undefined): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(now ?? {})) {
    if ((then as Record<string, unknown> | undefined)?.[key] !== undefined) continue;
    if (Array.isArray(value)) out[key] = [];
    else if (typeof value === "string") out[key] = "";
  }
  return out;
}

/** `current` with what the snapshot holds put back. */
export function applyResumeEditorSnapshot(
  current: Resume,
  snapshot: ResumeEditorSnapshot,
): Resume {
  const { content, profileSummary } = snapshot.resume;
  return {
    ...current,
    ...(Object.fromEntries(
      UNDOABLE.map((key) => [key, snapshot.resume[key]]),
    ) as unknown as ResumeEditorSnapshot["resume"]),
    content: {
      ...emptied(current.content, content),
      ...content,
      ...(content?.personalInfo
        ? { personalInfo: { ...emptied(current.content?.personalInfo, content.personalInfo), ...content.personalInfo } }
        : {}),
    } as Resume["content"],
    profileSummary: profileSummary ?? (current.profileSummary === undefined ? undefined : ""),
    layout: snapshot.layout as Resume["layout"],
    sectionOrder: toSectionOrderPayload(snapshot.sections),
  };
}

export function resumeEditorSnapshotSignature(
  snapshot: ResumeEditorSnapshot,
): string {
  try {
    return JSON.stringify(snapshot);
  } catch {
    return String(Date.now());
  }
}
