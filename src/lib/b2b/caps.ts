import type { User } from "@/lib/api";

/**
 * What the signed-in staff member can do in the institute portal. Mirrors the server's CAPS table
 * (interview-core/src/services/institution/scope.ts); the server always re-checks.
 */
export type InstituteCaps = {
  manageSettings: boolean;
  manageBatches: boolean;
  manageStudents: boolean;
  manageSchedules: boolean;
  /** Phase 8: create and edit scoring rubrics. */
  manageRubrics: boolean;
  export: boolean;
};

export function instituteCaps(profile: Pick<User, "accessRole"> | null | undefined): InstituteCaps {
  const role = profile?.accessRole;
  const head = role === "institution_admin" || role === "super_admin";
  const manager = head || role === "institution_interview_manager";
  return { manageSettings: head, manageBatches: manager, manageStudents: manager, manageSchedules: manager, manageRubrics: manager, export: manager };
}
