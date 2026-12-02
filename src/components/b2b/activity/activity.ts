import type { AuditEventDto } from "@/lib/b2b/api";

export const ACTION_TEXT: Record<string, string> = {
  "institution.created": "set up the institute",
  "institution.profile_updated": "updated the institute profile",
  "institution.contract_updated": "changed the plan",
  "institution.settings_updated": "changed the configuration",
  "institution.go_live": "made the institute live",
  "institution.mark_demo": "moved the institute to setup",
  "institution.suspend": "paused access",
  "institution.reactivate": "restored access",
  "academic_config.update": "changed the academic structure",
  "academic_item.create": "added to the academic structure",
  "academic_item.update": "edited the academic structure",
  "academic_item.archive": "archived an academic item",
  "academic_item.restore": "restored an academic item",
  "academic_item.delete": "deleted an academic item",
  "academic_item.import": "imported academic items from CSV",
  "batch.create": "created a batch",
  "batch.update": "edited a batch",
  "batch.archive": "archived a batch",
  "batch.restore": "restored a batch",
  "batch.members_add": "added students to a batch",
  "batch.members_remove": "removed a student from a batch",
  "student.suspend": "suspended a student",
  "student.restore": "restored a student",
  "student.remove": "removed a student from the institute",
  "student.batches": "changed a student's batches",
  "student.import": "imported students from CSV",
  "invitation.created": "sent an invite",
  "invitation.resent": "resent an invite",
  "invitation.revoked": "revoked an invite",
  "invitation.accepted": "accepted an invite",
  "export.batches": "exported batches (CSV)",
  "export.students": "exported students (CSV)",
  "export.batch_roster": "exported a batch roster (CSV)",
};

export type Area = "configuration" | "academic" | "batches" | "students" | "team" | "schedules" | "exports" | "plan" | "other";
export const AREA_LABEL: Record<Area, string> = {
  configuration: "Configuration",
  academic: "Academic structure",
  batches: "Batches",
  students: "Students",
  team: "Team",
  schedules: "Schedules",
  exports: "Exports",
  plan: "Plan & institute",
  other: "Other",
};

export function areaOf(action: string): Area {
  if (action === "institution.settings_updated") return "configuration";
  if (action.startsWith("academic")) return "academic";
  if (action.startsWith("batch.")) return "batches";
  if (action.startsWith("student.")) return "students";
  if (action.startsWith("invitation.") || action.startsWith("staff.")) return "team";
  if (action.startsWith("assignment.") || action.startsWith("schedule.") || action.startsWith("rubric.")) return "schedules";
  if (action.startsWith("export.")) return "exports";
  if (action.startsWith("institution.")) return "plan";
  return "other";
}

export function describe(e: AuditEventDto): string {
  const base = ACTION_TEXT[e.action] ?? e.action.replace(/[._]/g, " ");
  return e.target?.label ? `${base} · ${e.target.label}` : base;
}

export function actorOf(e: AuditEventDto): string {
  return e.actorRole === "super_admin" ? "InterviewTrix admin" : e.actorName || "Someone on your team";
}

export type Change = { field: string; from: string; to: string };

const LABELS: Record<string, string> = {
  selfPracticeEnabled: "Self-practice",
  resumeEnabled: "Resume builder",
  resumeLimit: "Resumes per student",
  timezone: "Time zone",
  hiddenProducts: "Hidden tools",
  name: "Name",
  code: "Code",
  status: "Status",
};

function show(v: unknown): string {
  if (v === null || v === undefined || v === "") return "—";
  if (typeof v === "boolean") return v ? "On" : "Off";
  if (Array.isArray(v)) return v.length ? v.map(String).join(", ") : "None";
  if (typeof v === "object") return JSON.stringify(v);
  return String(v);
}

function humanKey(path: string): string {
  const parts = path.split(".");
  const last = parts[parts.length - 1];
  if (parts[0] === "interviewLimits") return `${last.replace(/_/g, " ")} limit`;
  return LABELS[last] ?? last.replace(/([A-Z])/g, " $1").replace(/^./, (c) => c.toUpperCase());
}

function flat(v: unknown, prefix = "", out: Record<string, unknown> = {}, depth = 0): Record<string, unknown> {
  if (v && typeof v === "object" && !Array.isArray(v) && depth < 2) {
    for (const [k, val] of Object.entries(v as Record<string, unknown>)) flat(val, prefix ? `${prefix}.${k}` : k, out, depth + 1);
  } else if (prefix) out[prefix] = v;
  return out;
}

/** The fields that changed between an event's before and after values (max 8, readable labels). */
export function changesOf(e: AuditEventDto): Change[] {
  if (e.before === undefined && e.after === undefined) return [];
  const a = flat(e.before);
  const b = flat(e.after);
  const keys = [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => !/(updatedAt|createdAt|_id|ClerkId|clerkId)$/.test(k));
  const out: Change[] = [];
  for (const k of keys) {
    const from = show(a[k]);
    const to = show(b[k]);
    if (from !== to) out.push({ field: humanKey(k), from, to });
  }
  return out.slice(0, 8);
}

export function dayLabel(iso: string, now = new Date()): string {
  const d = new Date(iso);
  const start = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((start(now) - start(d)) / 86_400_000);
  if (diff === 0) return "Today";
  if (diff === 1) return "Yesterday";
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

function cell(v: string): string {
  const safe = /^[=+\-@]/.test(v) ? `'${v}` : v;
  return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/** Excel-safe CSV of the visible events. */
export function toCsv(rows: AuditEventDto[]): string {
  const head = ["When", "Who", "What", "Area", "Changes", "Note"];
  const lines = rows.map((e) =>
    [new Date(e.createdAt).toISOString(), actorOf(e), describe(e), AREA_LABEL[areaOf(e.action)], changesOf(e).map((c) => `${c.field}: ${c.from} → ${c.to}`).join("; "), e.note ?? ""].map(cell).join(","),
  );
  return "﻿" + [head.join(","), ...lines].join("\r\n");
}
