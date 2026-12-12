// @vitest-environment jsdom
import React from "react";
import { afterEach, describe, expect, it } from "vitest";
import { act, cleanup, render, text } from "@/test-utils/render";
import { useResumeSaveQueue, type ResumeSaveQueue } from "@/hooks/useResumeSaveQueue";
import { typedField } from "@/lib/pageField";
import type { CanvasEditApi } from "../CanvasEditContext";
import { EdText, richEditProps, stableHtml } from "../Editable";

type Typed = ReturnType<typeof typedField>;
const canvas = { commitField: () => undefined, commitSectionTitle: () => undefined, focus: null } as unknown as CanvasEditApi;
let queue: ResumeSaveQueue<Typed[]>;
const sent: Typed[][] = [];

/** A page field and a bullet field, saved while typed in, the way the editor does it. */
function Editor() {
  const read = () => Array.from(document.querySelectorAll<HTMLElement>("[data-rx-path]")).map(typedField);
  const save = useResumeSaveQueue<Typed[]>("r1", {
    read,
    same: (a, b) => JSON.stringify(a) === JSON.stringify(b),
    send: async (typed) => void sent.push(typed),
    isConflict: () => false,
  });
  queue = save.queue;
  return (
    <div className="resume-page">
      <p>{save.status.saving ? "Saving" : save.status.dirty ? "Unsaved" : "Saved"}</p>
      <EdText canvas={canvas} path="personalInfo.fullName" value="Old" />
      <div {...richEditProps(canvas, "experience.0.description")} dangerouslySetInnerHTML={stableHtml("<ul><li>Old</li></ul>")} />
    </div>
  );
}

afterEach(() => {
  cleanup();
  sent.length = 0;
});

describe("typing while the resume saves", () => {
  it.each([
    ["a field", "[data-rx-path='personalInfo.fullName']", { path: "personalInfo.fullName", value: "New name" }],
    ["a bullet", "[data-rx-path='experience.0.description']", { path: "experience.0.description", value: "<ul><li>New name</li></ul>" }],
  ])("%s: the words are saved, the text and the caret stay put", async (_what, selector, saved) => {
    render(<Editor />);
    const field = document.querySelector<HTMLElement>(selector)!;
    act(() => field.focus());
    const line = (field.querySelector("li") ?? field).firstChild as Text;
    line.data = "New name"; // typed
    const selection = window.getSelection()!;
    selection.collapse(line, 4);

    act(() => queue.markDirty());
    expect(text()).toContain("Unsaved");
    await act(async () => queue.saveNow());
    expect(text()).toContain("Saved");

    expect(sent[0].filter(Boolean)).toEqual([saved]);
    expect(document.querySelector(selector)).toBe(field);
    expect((field.querySelector("li") ?? field).firstChild).toBe(line);
    expect(line.data).toBe("New name");
    expect([selection.anchorNode, selection.anchorOffset]).toEqual([line, 4]);
    expect(document.activeElement).toBe(field);
  });
});
