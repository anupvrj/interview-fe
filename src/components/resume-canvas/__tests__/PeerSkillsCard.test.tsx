// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { button, cleanup, click, render } from "@/test-utils/render";
import { PeerSkillsCard } from "../PeerSkillsCard";

afterEach(cleanup);

describe("PeerSkillsCard", () => {
  it("groups the role's skills into technical and ways of working", () => {
    const view = render(
      <PeerSkillsCard
        role="Financial Analyst"
        skills={[{ name: "Variance analysis", type: "technical" }, { name: "Hyperion", type: "technical" }, { name: "Business partnering", type: "soft" }]}
        onAdd={() => {}}
        onDismiss={() => {}}
      />,
    );
    const text = view.container.textContent ?? "";
    expect(text).toContain("Technical");
    expect(text).toContain("Soft skills");
    expect(text.indexOf("Hyperion")).toBeLessThan(text.indexOf("Business partnering"));
  });

  it("explains a failed check and offers a re-run instead of a generic list", () => {
    const onRerun = vi.fn();
    const view = render(<PeerSkillsCard role="Financial Analyst" skills={[]} unavailable onRerun={onRerun} onAdd={() => {}} onDismiss={() => {}} />);
    expect(view.container.querySelector('[role="status"]')?.textContent).toContain("try again");
    click(button(/try again/i));
    expect(onRerun).toHaveBeenCalled();
  });
});
