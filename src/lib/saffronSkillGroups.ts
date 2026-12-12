/** Headings for skills stored under these keys; any other key is its own heading. */
const KEY_LABELS: Record<string, string> = {
  programmingLanguages: "Programming Languages",
  frameworksLibraries: "Frameworks & Libraries",
  coreConcepts: "Core Concepts",
  developerTools: "Developer Tools",
};

function linesOf(data: unknown): string[] {
  if (Array.isArray(data)) return data.flatMap(linesOf);
  if (data && typeof data === "object") {
    return Object.entries(data).map(([key, value]) => {
      const skills = linesOf(value).join(", ");
      return skills && `${KEY_LABELS[key] ?? key}: ${skills}`;
    });
  }
  if (typeof data !== "string") return [];
  const text = data.replace(/<\/?(?:br|p|li|div|ul|ol)\b[^>]*>/gi, "\n").replace(/<[^>]+>/g, "");
  // Turns "&amp;" back into "&".
  const plain = typeof DOMParser === "undefined" ? text : new DOMParser().parseFromString(text, "text/html").body.textContent ?? "";
  return plain.split("\n").map((line) => line.replace(/\s+/g, " ").trim()).filter(Boolean);
}

/**
 * The Saffron Line design's skill rows. "Tools: Figma, Jira" keeps its heading; skills that
 * have none share a row without one.
 */
export function saffronSkillGroups(data: unknown): { label: string; value: string }[] {
  const groups: { label: string; value: string }[] = [];
  for (const line of linesOf(data)) {
    const [, label, value] = /^([^:]+):\s*(.+)$/.exec(line) ?? [];
    const last = groups[groups.length - 1];
    if (label) groups.push({ label: label.trim(), value });
    else if (last && !last.label) last.value += `, ${line}`;
    else if (line) groups.push({ label: "", value: line });
  }
  return groups;
}
