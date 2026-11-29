// @vitest-environment jsdom
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { button, cleanup, click, render, text } from "@/test-utils/render";
import type { AssignmentInput, AssignmentPreviewDto, ScheduleQuestion } from "@/lib/b2b/api";
import { QuestionsEditor, TopicsEditor } from "../GuidanceEditors";
import { ReviewStep } from "../ReviewStep";

afterEach(cleanup);

function QuestionsHarness({ initial, onChange }: { initial: ScheduleQuestion[]; onChange?: (q: ScheduleQuestion[]) => void }) {
  const [questions, setQuestions] = useState(initial);
  return (
    <QuestionsEditor
      questions={questions}
      onChange={(next) => {
        setQuestions(next);
        onChange?.(next);
      }}
    />
  );
}

const textareas = () => Array.from(document.querySelectorAll("textarea")).map((t) => t.value);

describe("QuestionsEditor", () => {
  it("reorders with the arrow buttons and disables moves past the ends", () => {
    render(<QuestionsHarness initial={[{ text: "First", required: true }, { text: "Second", required: false }]} />);
    expect((button("Move question 1 up") as HTMLButtonElement).disabled).toBe(true);
    expect((button("Move question 2 down") as HTMLButtonElement).disabled).toBe(true);
    click(button("Move question 2 up"));
    expect(textareas()).toEqual(["Second", "First"]);
  });

  it("toggles required with an accessible switch and removes a question", () => {
    const onChange = vi.fn();
    render(<QuestionsHarness initial={[{ text: "Why us?", required: true }]} onChange={onChange} />);
    const toggle = document.querySelector('[role="switch"]') as HTMLElement;
    expect(toggle.getAttribute("aria-checked")).toBe("true");
    click(toggle);
    expect(toggle.getAttribute("aria-checked")).toBe("false");
    expect(onChange).toHaveBeenLastCalledWith([{ text: "Why us?", required: false }]);
    click(button("Remove question 1"));
    expect(text()).toContain("No questions yet");
  });

  it("stops adding at 20 questions", () => {
    render(<QuestionsHarness initial={Array.from({ length: 20 }, (_, i) => ({ text: `Q${i}`, required: false }))} />);
    expect((button("Add question") as HTMLButtonElement).disabled).toBe(true);
    expect(text()).toContain("20 / 20");
  });
});

describe("TopicsEditor", () => {
  it("adds a topic with default weight and depth, and shows the field error", () => {
    const onChange = vi.fn();
    render(<TopicsEditor topics={[]} onChange={onChange} error="Every topic needs a name" />);
    click(button("Add topic"));
    expect(onChange).toHaveBeenCalledWith([{ name: "", weight: 3, depth: "intermediate" }]);
    expect(document.querySelector('[role="alert"]')?.textContent).toContain("Every topic needs a name");
  });
});

describe("ReviewStep", () => {
  const input: AssignmentInput = {
    title: "Week 1",
    interviewType: "technical_screening",
    durationMinutes: 30,
    role: "Backend developer",
    experience: 0,
    language: "en",
    topics: [{ name: "SQL", weight: 4, depth: "advanced" }],
    questions: [{ text: "Explain an index", required: true }],
    audience: { batchIds: ["b1"], clerkIds: [] },
    opensAt: "2026-12-01T04:30:00.000Z",
    closesAt: "2026-12-08T04:30:00.000Z",
  };
  const preview: AssignmentPreviewDto = {
    recipients: [{ clerkId: "u1", name: "Asha", email: "asha@x.in", batchNames: ["CSE A"] }],
    skipped: [{ email: "ravi@x.in", reason: "suspended" }],
    count: 1,
  };
  const props = { input, rubric: null, typeLabel: "Technical screening", timeZone: "Asia/Kolkata", zone: "IST", batches: null, students: [], previewing: false, shortfall: null, onPreview: () => undefined };

  it("won't publish until recipients are checked", () => {
    render(<ReviewStep {...props} preview={null} previewStale={false} onPublish={() => undefined} />);
    expect((button("Publish to") as HTMLButtonElement).disabled).toBe(true);
    expect(text()).toContain("Check recipients before publishing");
    expect(text()).toContain("Explain an index");
  });

  it("shows recipients and skipped students, then allows publishing", () => {
    const onPublish = vi.fn();
    render(<ReviewStep {...props} preview={preview} previewStale={false} onPublish={onPublish} />);
    expect(text()).toContain("Asha");
    expect(text()).toContain("ravi@x.in: Suspended");
    click(button("Publish to 1 student"));
    expect(onPublish).toHaveBeenCalled();
  });

  it("asks for a fresh check after the form changed", () => {
    render(<ReviewStep {...props} preview={preview} previewStale onPublish={() => undefined} />);
    expect((button("Publish to") as HTMLButtonElement).disabled).toBe(true);
    expect(text()).toContain("Check again before publishing");
  });

  it("won't publish to nobody", () => {
    render(<ReviewStep {...props} preview={{ recipients: [], skipped: [], count: 0 }} previewStale={false} onPublish={() => undefined} />);
    expect((button("Publish to") as HTMLButtonElement).disabled).toBe(true);
    expect(text()).toContain("No one would get this interview");
  });

  it("warns when the checked students don't fit in this month's limit", () => {
    render(<ReviewStep {...props} preview={preview} previewStale={false} shortfall={{ left: 0, over: 1 }} onPublish={() => undefined} />);
    expect(document.querySelector('[role="alert"]')?.textContent).toContain("Only 0 more students can be scheduled this month");
    expect(text()).toContain("Remove 1 or open the window next month");
  });
});
