// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { act, button, cleanup, click, flush, render } from "@/test-utils/render";

const aiCoverLetter = vi.hoisted(() => vi.fn(async () => ({ text: "Dear team,", dropped: 0 })));
vi.mock("@/lib/api", () => ({ resumeApi: { aiCoverLetter } }));
vi.mock("@/components/b2b/student/ResumePolicyGuard", () => ({ resumeRefusalFrom: () => null, useResumePolicyGuard: () => ({ featureOff: {} }) }));

import { CoverLetterDialog } from "../CoverLetterDialog";

afterEach(cleanup);

const dialog = (job?: string) => <CoverLetterDialog open onOpenChange={() => {}} resumeText="Built things" defaultJobDescription={job} />;
const box = (label: string) => document.querySelector<HTMLTextAreaElement>(`textarea[aria-label="${label}"]`);

function type(el: HTMLTextAreaElement, value: string) {
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(el, value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

it("uses the job the resume is matched with now", () => {
  const view = render(dialog("Old job"));
  expect(box("Job post")!.value).toBe("Old job");
  view.rerender(dialog("New job"));
  expect(box("Job post")!.value).toBe("New job");
});

it("starts with that job's title and company", () => {
  const filled = () => [...document.querySelectorAll("input")].map((i) => i.value);
  const view = render(<CoverLetterDialog open onOpenChange={() => {}} resumeText="x" defaultRole="Store Lead" defaultCompany="Northwind" />);
  expect(filled()).toEqual(expect.arrayContaining(["Store Lead", "Northwind"]));
  view.rerender(<CoverLetterDialog open onOpenChange={() => {}} resumeText="x" defaultRole="Buyer" defaultCompany="Acme" />);
  expect(filled()).toEqual(expect.arrayContaining(["Buyer", "Acme"]));
});

it("clearing the letter's text leaves its box on screen", async () => {
  render(dialog());
  click(button("Write my cover letter"));
  await flush();
  type(box("Cover letter")!, "");
  expect(box("Cover letter")).not.toBeNull();
});
