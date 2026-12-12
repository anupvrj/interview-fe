// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { SampleTextNotice } from "../SampleTextNotice";
import { button, cleanup, click, render, text } from "@/test-utils/render";

afterEach(cleanup);

describe("SampleTextNotice", () => {
  it("says how much sample text is left, what it costs, and offers Show me / Remove", () => {
    const h = { onShow: vi.fn(), onRemove: vi.fn() };
    render(<SampleTextNotice count={3} examples={["Tech Company Inc.", "Skill 1", "Sample Project"]} removing={false} {...h} />);
    expect(text()).toContain("3 sample items still on your resume");
    expect(text()).toContain("(“Tech Company Inc.”, “Skill 1”, …)");
    expect(text()).toContain("your ATS score stays below 60");
    click(button("Show me"));
    click(button("Remove samples"));
    expect(h.onShow).toHaveBeenCalled();
    expect(h.onRemove).toHaveBeenCalled();
  });

  it("uses the number the score is held at, when the last check held it", () => {
    for (const inPanel of [true, false]) {
      render(<SampleTextNotice inPanel={inPanel} cap={25} count={3} examples={[]} removing={false} onShow={vi.fn()} onRemove={vi.fn()} />);
      expect(text()).toContain("your ATS score is held at 25.");
      expect(text()).not.toContain("60");
      cleanup();
    }
  });

  it("doesn't say a higher score is already held, when the samples were found after the check", () => {
    render(<SampleTextNotice inPanel cap={55} score={90} count={1} examples={[]} removing={false} onShow={vi.fn()} onRemove={vi.fn()} />);
    expect(text()).toContain("your ATS score will be held at 55 from the next check.");
  });

  it("phones get one short line; Remove is disabled while it works", () => {
    render(<SampleTextNotice count={1} examples={["Tech Company Inc."]} removing compact onShow={vi.fn()} onRemove={vi.fn()} />);
    expect(text()).toContain("1 sample item still on your resume");
    expect(text()).not.toContain("stays below 60");
    expect((button("Remove samples") as HTMLButtonElement).disabled).toBe(true);
  });
});
