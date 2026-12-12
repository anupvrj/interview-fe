import type { Resume } from "@/lib/api";
import { dateOfBirthForStorage } from "@/lib/dateOfBirth";
import { plainFieldText, sanitizeRichHtml, setAtPath } from "@/components/resume-canvas/canvasOps";
import { fieldUnchangedSinceFocus } from "@/components/resume-canvas/Editable";

/**
 * Fields typed into on the resume page ("experience.0.company", "@profileSummary"…). They reach
 * the editor's state only when the caret leaves them; these helpers read one mid-typing so it
 * can be saved without touching the page (a re-render under the caret would make it jump).
 */

/** The field being typed in, or null when nothing has changed in it since it got the caret. */
export function typedField(el: HTMLElement | null): { path: string; value: string } | null {
  const path = el?.getAttribute("data-rx-path");
  if (!el || !path || fieldUnchangedSinceFocus(el)) return null;
  if (!el.hasAttribute("data-rx-rich")) return { path, value: plainFieldText(el.textContent ?? "") };
  // Same as leaving the field: an empty list someone started stays an empty field.
  const empty = !(el.textContent ?? "").trim() && !el.querySelector("img");
  return { path, value: empty ? "" : sanitizeRichHtml(el.innerHTML) };
}

/** The summary is stored twice: the page prints one, the checks read the other. Keep both in step. */
export function withSummary(resume: Resume, summary: string): Resume {
  const content = resume.content as Resume["content"] & { profileSummary?: unknown };
  return {
    ...resume,
    profileSummary: summary,
    content: (typeof content.profileSummary === "string" ? { ...content, profileSummary: summary } : content) as Resume["content"],
  };
}

/** The custom sections with one's text set, or null when that section is gone. */
export function withCustomSection(
  list: Resume["content"]["customSections"],
  sections: { id: string; title: string }[],
  id: string,
  value: string,
): NonNullable<Resume["content"]["customSections"]> | null {
  if (list?.some((cs) => cs.id === id)) return list.map((cs) => (cs.id === id ? { ...cs, content: value } : cs));
  // On the page with no saved text (it was emptied): start it.
  const section = sections.find((s) => s.id === id);
  return section ? [...(list ?? []), { id, title: section.title, content: value }] : null;
}

/** The resume and sections with one page field set to `value`. */
export function withFieldValue<S extends { id: string; title: string }>(
  resume: Resume,
  sections: S[],
  path: string,
  value: string,
): { resume: Resume; sections: S[] } {
  if (path === "@profileSummary") return { resume: withSummary(resume, value), sections };
  if (path.startsWith("@section:")) {
    const id = path.slice("@section:".length);
    if (!value.trim()) return { resume, sections }; // a heading can't be emptied
    return { resume, sections: sections.map((s) => (s.id === id ? { ...s, title: value.trim() } : s)) };
  }
  if (path.startsWith("@custom:")) {
    const id = path.slice("@custom:".length);
    const customSections = withCustomSection(resume.content.customSections, sections, id, value);
    return customSections ? { resume: { ...resume, content: { ...resume.content, customSections } }, sections } : { resume, sections };
  }
  const stored = path === "personalInfo.dateOfBirth" ? dateOfBirthForStorage(value) : value;
  return { resume: { ...resume, content: setAtPath(resume.content, path, stored) }, sections };
}
