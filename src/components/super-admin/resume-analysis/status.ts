import type { AnalysisItemStatus } from "@/lib/api";

/** Same wording as Super Admin → Features, plus Beta. */
export const STATUS_OPTIONS: Array<{ value: AnalysisItemStatus; label: string }> = [
  { value: "disabled", label: "Disabled (Super Admin only)" },
  { value: "enabled", label: "Enabled (admins & testers)" },
  { value: "live", label: "Live (everyone)" },
  { value: "beta", label: "Beta (everyone, tagged)" },
];

/** Live and Beta reach every user. */
export const reachesEveryone = (status: AnalysisItemStatus) => status === "live" || status === "beta";

export function countLive(rows: Array<{ status: AnalysisItemStatus }>): { live: number; total: number } {
  return { live: rows.filter((r) => reachesEveryone(r.status)).length, total: rows.length };
}
