/** A 1–5 language level in the same words as the editor's level picker. */
export function formatLanguageLevel(level?: number): string {
  if (!level) return "";
  if (level >= 5) return "Native";
  if (level >= 4) return "Fluent";
  if (level >= 3) return "Intermediate";
  if (level >= 2) return "Elementary";
  return "Beginner";
}
