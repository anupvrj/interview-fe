// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, button, cleanup, click, flush, render, text } from "@/test-utils/render";
import { PersonalDetailsDialog } from "../PersonalDetailsDialog";

afterEach(cleanup);

const open = (info: Record<string, string>, props: { focusField?: string } = {}) => {
  const on = { onSave: vi.fn(), onClose: vi.fn(), onChangePhoto: vi.fn(), onRemovePhoto: vi.fn() };
  render(<PersonalDetailsDialog info={info} {...props} {...on} />);
  return on;
};
const field = (key: string) => document.querySelector<HTMLInputElement>(`#rx-personal-${key}`)!;
const type = (key: string, value: string) =>
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(field(key), value);
    field(key).dispatchEvent(new Event("input", { bubbles: true }));
  });

describe("PersonalDetailsDialog", () => {
  it("saves only what changed", () => {
    const on = open({ email: "a@b.co", nationality: "Indian" });
    expect(text()).toContain("Contact & personal details");
    type("nationality", " Nepali ");
    type("email", "x");
    type("email", "a@b.co"); // typed and put back
    click(button("Done"));
    expect(on.onSave.mock.calls).toEqual([[{ nationality: "Nepali" }]]);
    expect(on.onClose).toHaveBeenCalledTimes(1);
  });

  it("closing without a change saves nothing; closing with the × saves too", () => {
    const on = open({ phone: "1" });
    click(button("Close"));
    expect(on.onSave).not.toHaveBeenCalled();
    expect(on.onClose).toHaveBeenCalled();
    cleanup();

    const again = open({ phone: "1" });
    type("phone", "2");
    click(button("Close"));
    expect(again.onSave.mock.calls).toEqual([[{ phone: "2" }]]);
  });

  it("an older passport number shows, and clearing it really clears it", () => {
    const on = open({ passport: "P123" });
    expect(field("passportNo").value).toBe("P123");
    type("passportNo", "");
    click(button("Done"));
    expect(on.onSave.mock.calls).toEqual([[{ passportNo: "", passport: "" }]]);
  });

  it("a date kept as words stays readable", () => {
    const on = open({ dateOfBirth: "12/04/1999", passportDateOfIssue: "2020-01-02" });
    expect([field("dateOfBirth").type, field("dateOfBirth").value]).toEqual(["text", "12/04/1999"]);
    expect([field("passportDateOfIssue").type, field("passportDateOfIssue").value]).toEqual(["date", "2020-01-02"]);
    type("dateOfBirth", "13/04/1999");
    click(button("Done"));
    expect(on.onSave.mock.calls).toEqual([[{ dateOfBirth: "1999-04-13" }]]);
  });

  it("starts in the field asked for", async () => {
    open({}, { focusField: "phone" });
    await flush();
    expect(document.activeElement).toBe(field("phone"));
  });

  it("changing the photo saves what was typed first", () => {
    const on = open({});
    type("gender", "Female");
    click(button("Add photo"));
    expect(on.onSave.mock.calls).toEqual([[{ gender: "Female" }]]);
    expect(on.onClose.mock.invocationCallOrder[0]).toBeLessThan(on.onChangePhoto.mock.invocationCallOrder[0]);
  });
});
