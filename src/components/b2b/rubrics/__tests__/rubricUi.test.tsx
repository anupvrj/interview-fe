// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, button, cleanup, click, flush, render, text } from "@/test-utils/render";
import { B2BApiError, type RubricDetailDto, type RubricDto } from "@/lib/b2b/api";

const push = vi.fn();
const replace = vi.fn();
const search = { value: "" };
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace }),
  useSearchParams: () => new URLSearchParams(search.value),
  usePathname: () => "/dashboard/institute/i1/schedules/rubrics",
}));
vi.mock("next/font/google", () => {
  const font = () => ({ className: "", variable: "", style: {} });
  return { Geist: font, Geist_Mono: font, Caveat: font };
});
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), warning: vi.fn() }));
vi.mock("sonner", () => ({ toast }));

const api = vi.hoisted(() => ({ list: vi.fn(), get: vi.fn(), create: vi.fn(), update: vi.fn(), archive: vi.fn(), restore: vi.fn() }));
vi.mock("@/lib/b2b/api", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/b2b/api")>();
  return { ...real, rubricApi: api };
});

import { RubricDetail } from "../RubricDetail";
import { RubricForm } from "../RubricForm";
import { RubricList } from "../RubricList";
import { emptyRubricForm, rubricTypeLabels } from "../rubricModel";

const labels = rubricTypeLabels();

function type(el: HTMLInputElement | HTMLTextAreaElement, value: string) {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  act(() => {
    Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
const byLabel = <T extends HTMLElement>(label: string) => {
  const el = document.querySelector<T>(`[aria-label="${label}"]`);
  if (!el) throw new Error(`No element labelled ${label}`);
  return el;
};
const nameInput = () => document.querySelector('input[placeholder^="e.g. Campus"]') as HTMLInputElement;
function dialogButton(label: string): HTMLElement {
  const dialog = document.querySelector('[role="alertdialog"]');
  const el = Array.from(dialog?.querySelectorAll<HTMLElement>("button") ?? []).find((b) => b.textContent?.trim() === label);
  if (!el) throw new Error(`No dialog button ${label}. Body: ${text().slice(0, 300)}`);
  return el;
}

const rubric = (p: Partial<RubricDto> = {}): RubricDto => ({
  familyId: "f1",
  version: 2,
  name: "Tech round",
  description: "",
  interviewTypes: ["technical_screening"],
  criteria: [
    { key: "communication", label: "Communication", description: "Clear", weight: 3 },
    { key: "depth", label: "Depth", description: "", weight: 1 },
  ],
  status: "active",
  usedBy: 4,
  createdAt: "2026-11-01T04:30:00.000Z",
  updatedAt: "2026-11-02T04:30:00.000Z",
  ...p,
});
const detail = (p: Partial<RubricDto> = {}): RubricDetailDto => ({
  ...rubric(p),
  versions: [
    { version: 2, createdAt: "2026-11-02T04:30:00.000Z", updatedByName: "Meera" },
    { version: 1, createdAt: "2026-11-01T04:30:00.000Z", updatedByName: null },
  ],
});

beforeEach(() => {
  // Like a real frame: runs after React has committed the change.
  vi.spyOn(window, "requestAnimationFrame").mockImplementation((cb) => window.setTimeout(() => cb(0), 0));
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  search.value = "";
});

describe("RubricForm", () => {
  const renderForm = (onSubmit = vi.fn().mockResolvedValue(undefined)) => {
    render(<RubricForm initial={emptyRubricForm()} typeLabels={labels} submitLabel="Create rubric" cancelHref="/back" onSubmit={onSubmit} />);
    return onSubmit;
  };

  it("checks the fields before sending", async () => {
    const onSubmit = renderForm();
    click(button("Create rubric"));
    await flush();
    expect(onSubmit).not.toHaveBeenCalled();
    expect(text()).toContain("Give this rubric a name.");
    expect(byLabel<HTMLInputElement>("Criterion 1 name").getAttribute("aria-invalid")).toBe("true");
    // Focus moves to the first invalid field (the name), not left on the submit button.
    expect(document.activeElement).toBe(document.querySelector('[aria-invalid="true"]'));
    expect((document.activeElement as HTMLInputElement).placeholder).toContain("Campus placement");
  });

  it("starts from a sample, shows live weight shares, reorders and sends the input", async () => {
    const onSubmit = renderForm();
    click(button("Start from a sample"));
    expect(text()).toContain("4 / 12");
    // Weights 3, 4, 4, 2 of 13.
    expect(text()).toContain("23%");
    expect(text()).toContain("31%");
    expect(text()).toContain("15%");
    expect(text()).not.toContain("Start from a sample");

    click(button("Move criterion 4 up"));
    expect(byLabel<HTMLInputElement>("Criterion 3 name").value).toBe("Structure");
    click(button("Remove criterion 1"));
    expect(byLabel<HTMLInputElement>("Criterion 1 name").value).toBe("Problem solving");

    type(nameInput(), " Placement round ");
    click(document.querySelector<HTMLInputElement>('input[type="checkbox"]')!);
    click(button("Create rubric"));
    await flush();
    expect(onSubmit).toHaveBeenCalledTimes(1);
    const input = onSubmit.mock.calls[0][0];
    expect(input.name).toBe("Placement round");
    expect(input.interviewTypes).toEqual(["general_screening"]);
    expect(input.criteria.map((c: { label: string }) => c.label)).toEqual(["Problem solving", "Structure", "Technical depth"]);
  });

  it("keeps focus on a moved criterion at the top or bottom, and announces the move", async () => {
    renderForm();
    click(button("Start from a sample"));
    const up = byLabel<HTMLButtonElement>("Move criterion 2 up");
    up.focus();
    click(up);
    await flush();
    expect(byLabel<HTMLInputElement>("Criterion 1 name").value).toBe("Problem solving");
    // Its up arrow is now disabled, so focus goes to its down arrow.
    expect(document.activeElement).toBe(byLabel("Move criterion 1 down"));
    expect(document.querySelector('[aria-live="polite"].sr-only')?.textContent).toBe("Problem solving moved to position 1 of 4.");
    click(byLabel("Move criterion 3 down"));
    await flush();
    expect(document.activeElement).toBe(byLabel("Move criterion 4 up"));
  });

  it("links a server weight error to the weight control", async () => {
    renderForm(vi.fn().mockRejectedValue(new B2BApiError("Weight must be 1 to 5", "RUBRIC_INVALID", "criteria.0.weight", 400)));
    click(button("Start from a sample"));
    type(nameInput(), "R");
    click(button("Create rubric"));
    await flush();
    const select = byLabel<HTMLSelectElement>("Criterion 1 weight");
    expect(select.getAttribute("aria-invalid")).toBe("true");
    expect(document.getElementById(select.getAttribute("aria-describedby")!)?.textContent).toBe("Weight must be 1 to 5");
  });

  it("puts a server field error on the right criterion", async () => {
    renderForm(vi.fn().mockRejectedValue(new B2BApiError("Too similar to another criterion", "RUBRIC_INVALID", "criteria.2.label", 400)));
    click(button("Start from a sample"));
    type(nameInput(), "R");
    click(button("Create rubric"));
    await flush();
    expect(text()).toContain("Too similar to another criterion");
    expect(byLabel<HTMLInputElement>("Criterion 3 name").getAttribute("aria-invalid")).toBe("true");
    expect(byLabel<HTMLInputElement>("Criterion 1 name").getAttribute("aria-invalid")).toBe("false");
  });

  it("shows other errors as a banner", async () => {
    renderForm(vi.fn().mockRejectedValue(new B2BApiError("You have 50 active rubrics.", "RUBRIC_LIMIT", undefined, 409)));
    click(button("Start from a sample"));
    type(nameInput(), "R");
    click(button("Create rubric"));
    await flush();
    expect(document.querySelector('[role="alert"]')?.textContent).toContain("You have 50 active rubrics.");
  });
});

describe("RubricDetail", () => {
  it("saves a new version with the expected version and says so", async () => {
    api.get.mockResolvedValue(detail());
    render(<RubricDetail institutionId="i1" familyId="f1" canManage typeLabels={labels} />);
    await flush();
    expect(text()).toContain("Saving creates version 3");
    expect(text()).toContain("Version history");
    expect(text()).toContain("Meera");
    // Nothing changed yet: no empty version.
    expect((button("Save as version 3") as HTMLButtonElement).disabled).toBe(true);
    expect(text()).toContain("No changes to save yet.");
    type(byLabel<HTMLTextAreaElement>("Criterion 2: what good looks like"), "Goes beyond the basics");
    api.update.mockResolvedValue(rubric({ version: 3 }));
    api.get.mockResolvedValue({ ...detail({ version: 3 }), versions: [{ version: 3, createdAt: "2026-11-03T04:30:00.000Z", updatedByName: "Meera" }, ...detail().versions] });
    click(button("Save as version 3"));
    await flush();
    expect(api.update).toHaveBeenCalledWith("i1", "f1", expect.objectContaining({ expectedVersion: 2, name: "Tech round" }));
    expect(api.update.mock.calls[0][2].criteria).toEqual([
      { key: "communication", label: "Communication", description: "Clear", weight: 3 },
      { key: "depth", label: "Depth", description: "Goes beyond the basics", weight: 1 },
    ]);
    expect(toast.success).toHaveBeenCalledWith("Saved as version 3");
    expect(text()).toContain("Saving creates version 4");
  });

  it("explains when someone else changed the rubric and reloads it", async () => {
    api.get.mockResolvedValue(detail());
    render(<RubricDetail institutionId="i1" familyId="f1" canManage typeLabels={labels} />);
    await flush();
    api.update.mockRejectedValue(new B2BApiError("Changed", "RUBRIC_CHANGED", undefined, 409));
    type(nameInput(), "Tech round v3");
    click(button("Save as version 3"));
    await flush();
    expect(text()).toContain("Someone else saved a newer version of this rubric");
    click(button("Reload"));
    await flush();
    expect(api.get).toHaveBeenCalledTimes(2);
  });

  it("offers a reload when the rubric was archived while editing", async () => {
    api.get.mockResolvedValue(detail());
    render(<RubricDetail institutionId="i1" familyId="f1" canManage typeLabels={labels} />);
    await flush();
    api.update.mockRejectedValue(new B2BApiError("Archived", "RUBRIC_ARCHIVED", undefined, 409));
    type(nameInput(), "Tech round v3");
    click(button("Save as version 3"));
    await flush();
    expect(text()).toContain("Someone archived this rubric while you were editing");
    api.get.mockResolvedValue(detail({ status: "archived" }));
    click(button("Reload"));
    await flush();
    expect(text()).toContain("This rubric is archived");
  });

  it("is read-only when archived, with restore", async () => {
    api.get.mockResolvedValue(detail({ status: "archived" }));
    render(<RubricDetail institutionId="i1" familyId="f1" canManage typeLabels={labels} />);
    await flush();
    expect(text()).toContain("This rubric is archived");
    expect(document.querySelector('[aria-label="Criterion 1 name"]')).toBeNull();
    expect(text()).toContain("Communication");
    api.restore.mockResolvedValue(rubric());
    click(button("Restore"));
    await flush();
    click(dialogButton("Restore rubric"));
    await flush();
    expect(api.restore).toHaveBeenCalledWith("i1", "f1");
  });

  it("is read-only without the manage permission, and handles a missing rubric", async () => {
    api.get.mockResolvedValue(detail());
    render(<RubricDetail institutionId="i1" familyId="f1" canManage={false} typeLabels={labels} />);
    await flush();
    expect(document.querySelector('[aria-label="Criterion 1 name"]')).toBeNull();
    expect(text()).not.toContain("Save as version");
    cleanup();
    api.get.mockRejectedValue(new B2BApiError("Not found", "RUBRIC_NOT_FOUND", undefined, 404));
    render(<RubricDetail institutionId="i1" familyId="f1" canManage typeLabels={labels} />);
    await flush();
    expect(text()).toContain("This rubric doesn't exist");
  });
});

describe("RubricList", () => {
  it("lists active rubrics with counts and filters by status", async () => {
    api.list.mockResolvedValue({ items: [rubric(), rubric({ familyId: "f2", name: "Old HR", status: "archived", usedBy: 0, interviewTypes: [] })] });
    render(<RubricList institutionId="i1" canManage typeLabels={labels} />);
    await flush();
    expect(api.list).toHaveBeenCalledWith("i1", { status: "all" });
    expect(text()).toContain("Tech round");
    expect(text()).not.toContain("Old HR");
    expect(text()).toContain("1 / 50");
    const select = document.querySelector("select") as HTMLSelectElement;
    act(() => {
      select.value = "archived";
      select.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(replace).toHaveBeenCalledWith("/dashboard/institute/i1/schedules/rubrics?status=archived", { scroll: false });

    cleanup();
    search.value = "status=archived";
    render(<RubricList institutionId="i1" canManage typeLabels={labels} />);
    await flush();
    expect(text()).toContain("Old HR");
    expect(text()).toContain("Any AI interview");
  });

  it("archives after confirming, then reloads", async () => {
    api.list.mockResolvedValue({ items: [rubric()] });
    api.archive.mockResolvedValue(rubric({ status: "archived" }));
    render(<RubricList institutionId="i1" canManage typeLabels={labels} />);
    await flush();
    click(button("Archive Tech round"));
    await flush();
    expect(text()).toContain("Interviews already using it keep their copy");
    click(dialogButton("Archive rubric"));
    await flush();
    expect(api.archive).toHaveBeenCalledWith("i1", "f1");
    expect(toast.success).toHaveBeenCalledWith("Tech round archived");
    // The closing dialog keeps its own words (no flip to "Restore").
    expect(text()).not.toContain("Restore Tech round?");
    expect(api.list).toHaveBeenCalledTimes(2);
  });

  it("explains a refused restore", async () => {
    search.value = "status=archived";
    api.list.mockResolvedValue({ items: [rubric({ status: "archived" })] });
    api.restore.mockRejectedValue(new B2BApiError("You already have 50 active rubrics.", "RUBRIC_LIMIT", undefined, 409));
    render(<RubricList institutionId="i1" canManage typeLabels={labels} />);
    await flush();
    click(button("Restore Tech round"));
    await flush();
    click(dialogButton("Restore rubric"));
    await flush();
    expect(toast.error).toHaveBeenCalledWith("You already have 50 active rubrics.");
  });

  it("shows a first-rubric call to action, read-only rows without the permission, and load errors", async () => {
    api.list.mockResolvedValue({ items: [] });
    render(<RubricList institutionId="i1" canManage typeLabels={labels} />);
    await flush();
    expect(text()).toContain("No rubrics yet");
    expect(button("Create your first rubric").getAttribute("href")).toBe("/dashboard/institute/i1/schedules/rubrics/new");
    cleanup();

    api.list.mockResolvedValue({ items: [rubric()] });
    render(<RubricList institutionId="i1" canManage={false} typeLabels={labels} />);
    await flush();
    expect(text()).not.toContain("New rubric");
    expect(document.querySelector('[aria-label="Archive Tech round"]')).toBeNull();
    expect(button("View Tech round")).toBeTruthy();
    cleanup();

    api.list.mockRejectedValue(new B2BApiError("Server is down"));
    render(<RubricList institutionId="i1" canManage typeLabels={labels} />);
    await flush();
    expect(text()).toContain("Server is down");
  });
});
