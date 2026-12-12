// @vitest-environment jsdom
/**
 * B2B Phase 11: the batch form's "Staff who can see this batch" picker. The placement head ticks
 * coordinators and faculty; the list is sent as coordinatorClerkIds. Coordinators don't see it and
 * their saves never send the list.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, button, cleanup, click, flush, render, text } from "@/test-utils/render";
import type { BatchDto } from "@/lib/b2b/api";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() } }));
const role = vi.hoisted(() => ({ accessRole: "institution_admin" as string }));
vi.mock("@/components/roles/ActiveRoleProvider", () => ({ useActiveRole: () => ({ profile: { accessRole: role.accessRole }, ready: true }) }));
const api = vi.hoisted(() => ({ listStaff: vi.fn(), updateBatch: vi.fn(), createBatch: vi.fn() }));
vi.mock("@/lib/api", () => ({ adminApi: { listInstitutionStaff: api.listStaff } }));
vi.mock("@/lib/b2b/api", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/b2b/api")>();
  return { ...real, rosterApi: { ...real.rosterApi, updateBatch: api.updateBatch, createBatch: api.createBatch } };
});

import { BatchForm } from "../BatchForm";

const batch: BatchDto = {
  id: "b1",
  name: "CSE A",
  code: null,
  department: null,
  degree: null,
  specialisation: null,
  academicYear: null,
  graduationYear: null,
  studyYear: null,
  semester: null,
  section: null,
  maxStudents: null,
  startDate: null,
  endDate: null,
  notes: null,
  status: "active",
  archivedAt: null,
  memberCount: 0,
  coordinators: [{ clerkId: "user_fac", name: "Fatima", email: "f@x.test" }],
  createdAt: "2026-11-01T00:00:00.000Z",
  updatedAt: "2026-11-01T00:00:00.000Z",
};

const staff = [
  { clerkId: "user_head", name: "Head", email: "h@x.test", accessRole: "institution_admin" },
  { clerkId: "user_coord", name: "Chandra", email: "c@x.test", accessRole: "institution_interview_manager" },
  { clerkId: "user_fac", name: "Fatima", email: "f@x.test", accessRole: "institution_moderator" },
];

afterEach(cleanup);
beforeEach(() => {
  api.listStaff.mockReset().mockResolvedValue(staff);
  api.updateBatch.mockReset().mockImplementation(async (_i: string, _b: string, input: unknown) => ({ ...batch, ...(input as object) }));
});

const checkbox = (name: string) =>
  Array.from(document.querySelectorAll<HTMLLabelElement>("label")).find((l) => l.textContent?.includes(name))?.querySelector("input") as HTMLInputElement | undefined;

describe("BatchForm staff picker", () => {
  it("the placement head picks coordinators and faculty; the list is saved", async () => {
    role.accessRole = "institution_admin";
    render(<BatchForm institutionId="i1" open onOpenChange={() => undefined} batch={batch} academic={null} onSaved={() => undefined} />);
    await flush();
    expect(text()).toContain("Staff who can see this batch");
    // Coordinators and faculty only (the head sees every batch anyway).
    expect(checkbox("Head")).toBeUndefined();
    expect(checkbox("Fatima")?.checked).toBe(true);
    expect(checkbox("Chandra")?.checked).toBe(false);
    click(checkbox("Chandra")!);
    await act(async () => {
      click(button("Save batch"));
    });
    await flush();
    expect(api.updateBatch).toHaveBeenCalledTimes(1);
    expect((api.updateBatch.mock.calls[0][2] as { coordinatorClerkIds: string[] }).coordinatorClerkIds.sort()).toEqual(["user_coord", "user_fac"]);
  });

  it("coordinators don't see the picker and never send the list", async () => {
    role.accessRole = "institution_interview_manager";
    render(<BatchForm institutionId="i1" open onOpenChange={() => undefined} batch={batch} academic={null} onSaved={() => undefined} />);
    await flush();
    expect(text()).not.toContain("Staff who can see this batch");
    expect(api.listStaff).not.toHaveBeenCalled();
    await act(async () => {
      click(button("Save batch"));
    });
    await flush();
    expect(api.updateBatch.mock.calls[0][2]).not.toHaveProperty("coordinatorClerkIds");
  });
});
