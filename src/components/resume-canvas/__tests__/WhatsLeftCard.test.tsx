// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { button, cleanup, click, render, text } from "@/test-utils/render";
import { WhatsLeftCard } from "../WhatsLeftCard";

vi.mock("@/lib/api", () => ({ resumeApi: {} }));
afterEach(cleanup);

const props = {
  items: [{ kind: "contact" as const, key: "contact:email", field: "email" as const, label: "Add your email" }],
  onFillSlot: vi.fn(),
  onConfirmSkill: vi.fn(),
  onAddSuggestion: vi.fn(),
  onRemoveLine: vi.fn(),
  onEditContact: vi.fn(),
  onDismiss: vi.fn(),
};

describe("What's left for you", () => {
  it("above the page: one line until Show is pressed", () => {
    render(<WhatsLeftCard {...props} />);
    expect(text()).toContain("What's left for you · 1");
    expect(text()).not.toContain("Add your email");
    click(button("Show"));
    expect(text()).toContain("Add your email");
    click(button("Hide for now"));
    expect(text()).not.toContain("Add your email");
  });

  it("in the ATS panel: open", () => {
    render(<WhatsLeftCard {...props} inPanel />);
    expect(text()).toContain("Add your email");
  });
});
