// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, text } from "@/test-utils/render";
import { DatePickerPopover } from "../DatePickerPopover";
import { entryDates, withEntryDates } from "../canvasOps";

afterEach(cleanup);

describe("an entry's dates", () => {
  it("a course can be 'Present' too", () => {
    const onChange = vi.fn();
    render(<DatePickerPopover dates={{ startDate: "2024", endDate: "2026", current: false }} presentLabel="I still study here" onChange={onChange} onClose={() => {}} />);
    expect(text()).toContain("I still study here");
    act(() => document.querySelector<HTMLInputElement>('input[role="switch"]')!.click());
    expect(onChange).toHaveBeenCalledWith({ startDate: "2024", endDate: "", current: true });
  });

  it("education keeps 'Present' as its end date: it has no switch of its own", () => {
    const content = { education: [{ degree: "BCA", startDate: "2024", endDate: "2026" }] };
    const present = withEntryDates(content, "education.0", { startDate: "2024", endDate: "", current: true });
    expect(present.education[0]).toEqual({ degree: "BCA", startDate: "2024", endDate: "Present" });
    expect(entryDates(present.education[0])).toEqual({ startDate: "2024", endDate: "", current: true });
    expect(withEntryDates(present, "education.0", { startDate: "2024", endDate: "2027", current: false }).education[0].endDate).toBe("2027");
  });

  it("a job keeps its switch", () => {
    const content = { experience: [{ startDate: "2024", endDate: "2026" }] };
    const present = withEntryDates(content, "experience.0", { startDate: "2024", endDate: "", current: true });
    expect(present.experience[0]).toEqual({ startDate: "2024", endDate: "", current: true });
    expect(entryDates({ startDate: "2024", endDate: "Present" }).current).toBe(true);
  });
});
