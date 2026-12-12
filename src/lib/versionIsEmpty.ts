import type { Resume } from "@/lib/api";

function words(value: unknown): string {
  if (typeof value === "string") return value.replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ");
  if (Array.isArray(value)) return value.map(words).join(" ");
  if (value && typeof value === "object") return Object.entries(value).map(([key, v]) => (key === "id" || key === "_id" ? "" : words(v))).join(" ");
  return "";
}

/** A saved version with nothing written in it yet (the name and contact details don't count). */
export function versionIsEmpty({ content, profileSummary }: Pick<Resume, "content" | "profileSummary">): boolean {
  const { personalInfo: _contact, customSections, ...sections } = content ?? ({} as Resume["content"]);
  void _contact;
  return !words([profileSummary, sections, (customSections ?? []).map((s) => s.content)]).trim();
}
