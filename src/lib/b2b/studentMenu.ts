/**
 * Personal-account items in the student menu that the institute workspace may hide (set per
 * institute by InterviewTrix; off unless switched on). Mirrors BE contract.ts STUDENT_MENU_KEYS.
 */
export const STUDENT_MENU_KEYS = ["peer_interviews", "become_interviewer", "affiliate", "become_recruiter"] as const;
export type StudentMenuKey = (typeof STUDENT_MENU_KEYS)[number];

export const STUDENT_MENU_LABELS: Record<StudentMenuKey, string> = {
  peer_interviews: "Peer interviews",
  become_interviewer: "Become an interviewer (paid peer interviewer)",
  affiliate: "Affiliate programme",
  become_recruiter: "Become a recruiter",
};

const prefixes: [string, StudentMenuKey][] = [
  // Most specific first: the interviewer pages sit under peer interviews.
  ["/dashboard/peer-interviews/interviewer", "become_interviewer"],
  ["/dashboard/peer-interviews", "peer_interviews"],
  ["/dashboard/affiliate", "affiliate"],
  ["/dashboard/ix-recruiter", "become_recruiter"],
];

/** Which switch controls a dashboard path, or null when none does. */
export function studentMenuKeyFor(path: string | null | undefined): StudentMenuKey | null {
  if (!path) return null;
  const clean = path.split(/[?#]/)[0];
  for (const [prefix, key] of prefixes) {
    if (clean === prefix || clean.startsWith(`${prefix}/`)) return key;
  }
  return null;
}

/** False when the institute workspace hides this path (null menu = not a student in the workspace). */
export function studentMenuAllows(menu: Record<StudentMenuKey, boolean> | null | undefined, path: string | null | undefined): boolean {
  if (!menu) return true;
  const key = studentMenuKeyFor(path);
  return key ? menu[key] === true : true;
}
