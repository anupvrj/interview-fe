// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, button, cleanup, click, flush, render, text } from "@/test-utils/render";

/** The create-resume journey, from "How do you want to start?" to the editor, with canned answers (no AI). */

const h = vi.hoisted(() => ({
  push: vi.fn(),
  params: new URLSearchParams(),
  build: vi.fn(),
  create: vi.fn(),
  analyze: vi.fn(),
  extract: vi.fn(),
  closest: vi.fn(),
  cvUrl: vi.fn(),
  capture: vi.fn(),
  loadDummy: vi.fn(),
  templates: [] as { id: string; name: string; category: string; preview: string }[],
  aiOff: false,
}));

vi.mock("@clerk/nextjs", () => {
  const user = { id: "user_1", primaryEmailAddress: { emailAddress: "a@b.invalid" }, fullName: "Test" };
  return { useUser: () => ({ user, isLoaded: true }), useAuth: () => ({ getToken: async () => "t" }) };
});
vi.mock("next/navigation", () => {
  const router = { push: h.push };
  return { useRouter: () => router, useSearchParams: () => h.params };
});
vi.mock("next/image", () => ({ default: ({ src }: { src: string }) => <i data-img={src} /> }));
vi.mock("@tanstack/react-query", () => ({ useQuery: () => ({ data: undefined, isLoading: false }) }));
vi.mock("@/hooks/useDashboardInvalidation", () => ({ useDashboardInvalidation: () => ({ invalidate: async () => undefined }) }));
vi.mock("@/lib/analytics/productEvents", () => ({ track: () => undefined }));
vi.mock("@/features/hackathon/api", () => ({ hackathonApi: {} }));
vi.mock("@/components/TemplatePreview", () => ({ TemplatePreview: () => null }));
vi.mock("@/components/dashboard-2026/ui", () => ({ dash2026Scope: "", Eyebrow: ({ children }: { children: React.ReactNode }) => <p>{children}</p> }));
vi.mock("@/components/resume-builder/ResumeBuilderChatModeModal", () => ({ ResumeBuilderChatModeModal: () => null }));
vi.mock("@/components/resume-builder/ResumeBuilderVoicePanel", () => ({ ResumeBuilderVoicePanel: () => <p>voice panel</p> }));
vi.mock("@/components/resume-builder/ResumeBuilderChatPanel", () => ({
  ResumeBuilderChatPanel: ({ onReady }: { onReady: (p: object) => void }) => <button onClick={() => onReady({ personalInfo: { fullName: "Chat Person" } })}>finish chat</button>,
}));
vi.mock("@/components/b2b/student/ResumePolicyGuard", () => ({
  useResumePolicyGuard: () => ({ institute: false, policy: null, createBlock: null, featureOff: { aiWriter: h.aiOff } }),
  resumeRefusalFrom: () => null,
}));
vi.mock("@/lib/resume-template-availability", () => ({ fetchDisabledResumeTemplateIds: async () => [] }));
vi.mock("@/lib/hackathon-resume-template", () => ({ pickHackathonTemplate: () => "harvard" }));
vi.mock("@/lib/extension-job-handoff", () => ({ loadPendingJobCaptureFor: h.capture, normalizeCapturedJob: (j: object) => j }));
vi.mock("@/lib/resume-style/closestDesign", () => ({ findClosestDesigns: h.closest }));
vi.mock("@/lib/templateLoader", () => ({
  TemplateLoader: { loadTemplate: async () => ({ extended: { defaultSectionOrder: [] } }), loadDummyContent: h.loadDummy },
}));
vi.mock("@/lib/pdf-utils", () => {
  class PdfHasNoTextError extends Error {}
  return { PdfHasNoTextError, extractTextFromPDF: h.extract };
});
vi.mock("@/lib/resume-data-import", async (original) => ({
  ...(await original<typeof import("@/lib/resume-data-import")>()),
  buildResumeWithMeta: h.build,
  mapExtractedSectionsToContent: () => ({}),
  buildSectionOrderForExtractedContent: () => [],
}));
vi.mock("@/lib/api", () => ({
  userApi: {
    getMyProfile: async () => ({ onboardingCompleted: true }),
    getMyResumeUrl: h.cvUrl,
  },
  resumeApi: {
    checkResumeLimit: async () => ({ allowed: true }),
    getSelectableTemplates: async () => h.templates,
    create: h.create,
  },
  resumeDataExtractionApi: { analyzeJobDescription: h.analyze },
}));

import NewResumePage from "../page";
import { PdfHasNoTextError } from "@/lib/pdf-utils";

const RESUME = "Asha Rao\nasha@example.invalid\nEXPERIENCE\nAnalyst\nEDUCATION\nB.Sc\nSKILLS\nSQL";
const JOB = "Senior Data Analyst\nYou will own the weekly reports, work with product and finance, and know SQL well.";

async function open(params = "") {
  h.params = new URLSearchParams(params);
  const ui = render(<NewResumePage />);
  await flush();
  return ui;
}
async function choosePdf(name = "old.pdf", size = 1000) {
  const input = document.querySelector<HTMLInputElement>('input[type="file"]')!;
  const file = new File(["x".repeat(size)], name, { type: "application/pdf" });
  Object.defineProperty(input, "files", { value: [file], configurable: true });
  await act(async () => {
    input.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await flush();
}
const onCheck = () => document.querySelector("h1")!.textContent === "Check and build";
/** The reading screen ticks off and moves on by itself. */
async function readingDone(ms = 3000) {
  for (let waited = 0; waited < ms && !onCheck(); waited += 400) await flush(400);
}
async function uploadToCheck() {
  await open();
  await choosePdf();
  expect(text()).toContain("Reading your resume");
  await readingDone();
  expect(onCheck()).toBe(true);
}
function type(selector: string, value: string) {
  const el = document.querySelector<HTMLInputElement | HTMLTextAreaElement>(selector)!;
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  act(() => {
    Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
const submit = () =>
  act(() => {
    document.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
  });
const press = async (label: string | RegExp) => {
  click(button(label));
  await flush();
};
const wording = () => document.querySelector('[role="switch"]');
const built = () => h.build.mock.calls[0]![0] as Record<string, unknown>;

beforeEach(() => {
  h.templates = ["classic", "harvard", "atlantic-blue"].map((id) => ({ id, name: { classic: "Classic", harvard: "Harvard", "atlantic-blue": "Atlantic Blue" }[id]!, category: "simple", preview: `/resume-template-images/${id}.webp` }));
  h.aiOff = false;
  h.push.mockReset();
  h.build.mockReset().mockResolvedValue({ sections: {}, writerMeta: null });
  h.create.mockReset().mockResolvedValue({ resumeId: "res_new" });
  h.analyze.mockReset().mockResolvedValue({ requirements: { jobTitle: "Data Analyst, Reports" }, summary: "" });
  h.extract.mockReset().mockResolvedValue(RESUME);
  h.closest.mockReset().mockResolvedValue({ closest: "atlantic-blue", order: ["atlantic-blue", "classic", "harvard"], usedAi: false });
  h.cvUrl.mockReset().mockRejectedValue(new Error("404"));
  h.capture.mockReset().mockReturnValue(null);
  h.loadDummy.mockReset().mockResolvedValue({ personalInfo: {} });
  window.history.replaceState(null, "", "/dashboard/resumes/new"); // (they only go to the editor from here)
  sessionStorage.clear();
  localStorage.clear();
});
afterEach(() => cleanup());

describe("an old resume", () => {
  it("is read, moves on by itself, and is built in the closest design with clearer wording", async () => {
    await uploadToCheck();
    expect(text()).toContain("old.pdf");
    expect(text()).toContain("4 sections found");
    expect(text()).toContain("Atlantic Blue design");
    expect(text()).toContain("The closest one to your old resume");
    expect(wording()!.getAttribute("aria-checked")).toBe("true");
    await press("Build my resume");
    expect(h.build).toHaveBeenCalledTimes(1);
    expect(built()).toMatchObject({ source: "pdf", resumeText: RESUME, templateId: "atlantic-blue", enhance: true });
    expect(built().jobDescription).toBeUndefined();
    expect(h.analyze).not.toHaveBeenCalled();
    expect(h.push).toHaveBeenCalledWith("/dashboard/resumes/res_new/edit");
  });

  it("keeps their exact words, and uses the design they picked", async () => {
    await uploadToCheck();
    click(wording() as HTMLElement);
    await press("Change design");
    await press(/^Harvard$/);
    expect(text()).toContain("Harvard design");
    await press("Build my resume");
    expect(built()).toMatchObject({ enhance: false, templateId: "harvard" });
  });

  it("goes on without the closest design when that takes too long", async () => {
    h.closest.mockReturnValue(new Promise(() => undefined));
    await open();
    await choosePdf();
    await readingDone(2000);
    expect(onCheck()).toBe(false);
    expect(text()).toContain("Picking the closest design");
    await readingDone(6000);
    expect(onCheck()).toBe(true);
    expect(text()).toContain("Classic design");
  }, 12_000);

  it("can't be read: says so, with the other ways to go on", async () => {
    h.extract.mockRejectedValue(new PdfHasNoTextError());
    await open();
    await choosePdf("scan.pdf");
    expect(text()).toContain("We couldn't read this PDF");
    expect(text()).toContain("scan.pdf");
    expect(text()).toContain("No text found");
    await press("Import from LinkedIn");
    expect(text()).toContain("Paste your public profile link.");
  });

  it("wrong kind of file: says so and stays on the start", async () => {
    await open();
    await choosePdf("cv.docx");
    expect(text()).toContain("That isn't a PDF");
    expect(text()).toContain("How do you want to start?");
    expect(h.extract).not.toHaveBeenCalled();
  });

  it("dragged over the page: says where to drop it", async () => {
    await open();
    const drag = new Event("dragenter", { bubbles: true, cancelable: true });
    // What a browser gives while dragging: its type, not its name.
    Object.defineProperty(drag, "dataTransfer", { value: { types: ["Files"], items: [{ kind: "file", type: "application/pdf", getAsFile: () => null }], files: [] } });
    await act(async () => {
      document.querySelector("h1")!.dispatchEvent(drag);
    });
    await flush();
    expect(text()).toContain("Drop your PDF anywhere");
  });

  it("gone back from while it's read: stays on the start when the reading ends", async () => {
    let read!: (t: string) => void;
    h.extract.mockReturnValue(new Promise((r) => (read = r)));
    await open();
    await choosePdf();
    await press("Back");
    read(RESUME);
    await readingDone();
    expect(text()).toContain("How do you want to start?");
  });

  it("offers the CV on their profile first", async () => {
    h.cvUrl.mockResolvedValue({ url: "https://files.invalid/cv.pdf", filename: "My_CV.pdf" });
    await open();
    await press("Upload a resume");
    expect(text()).toContain("Use the CV you have?");
    expect(text()).toContain("My_CV.pdf");
    expect(text()).not.toContain("Import from LinkedIn");
    await press("Back");
    expect(text()).toContain("How do you want to start?");
  });

  it("is still there after a refresh on the check step", async () => {
    await uploadToCheck();
    click(wording() as HTMLElement);
    await flush();
    cleanup();
    await open();
    expect(onCheck()).toBe(true);
    expect(text()).toContain("old.pdf");
    expect(text()).toContain("Atlantic Blue design");
    expect(wording()!.getAttribute("aria-checked")).toBe("false");
  });

  it("a build that fails: back on the check step, and it can be built again", async () => {
    h.build.mockRejectedValueOnce(new Error("The AI is busy"));
    await uploadToCheck();
    await press("Build my resume");
    expect(text()).toContain("The AI is busy");
    expect(text()).toContain("old.pdf");
    await press("Build my resume");
    expect(h.create).toHaveBeenCalledTimes(1);
  });
});

describe("a target job", () => {
  it("is read once, named, and fitted to", async () => {
    await uploadToCheck();
    await press("Add a job post");
    type("textarea", "Too short");
    expect((button("Use this job") as HTMLButtonElement).disabled).toBe(true);
    type("textarea", JOB);
    await press("Use this job");
    expect(text()).toContain("Data Analyst, Reports");
    expect(text()).toContain("We fit your resume to this job");
    await press("Build for this job");
    expect(h.analyze).toHaveBeenCalledTimes(1);
    expect(built()).toMatchObject({ jobDescription: JOB, jdRequirements: { jobTitle: "Data Analyst, Reports" } });
  });

  it("taken out again: built without one", async () => {
    await uploadToCheck();
    await press("Add a job post");
    type("textarea", JOB);
    await press("Use this job");
    await press("Change target job");
    await press("Build without a job");
    await press("Build my resume");
    expect(built().jobDescription).toBeUndefined();
    expect(built().jdRequirements).toBeUndefined();
    expect(h.create.mock.calls[0]![1].atsScoringContext).toBeUndefined();
  });

  it("from the Chrome extension: already added, read when it's built", async () => {
    h.capture.mockReturnValue({ title: "Growth Analyst", jobDescription: JOB });
    await uploadToCheck();
    expect(text()).toContain("Growth Analyst");
    expect(h.analyze).not.toHaveBeenCalled();
    await press("Build for this job");
    expect(h.analyze).toHaveBeenCalledTimes(1);
    expect(built().jobDescription).toBe(JOB);
  });
});

describe("the other ways to start", () => {
  it("LinkedIn: a pasted link becomes the name, a company page is refused, Classic is chosen", async () => {
    await open();
    await press("Import from LinkedIn");
    expect(text()).not.toContain("Upload a resume");
    type("#linkedin-handle", "https://www.linkedin.com/company/acme/");
    submit();
    expect(text()).toContain("That isn't a personal profile link");
    type("#linkedin-handle", "https://www.linkedin.com/in/asha-rao/?utm=1");
    expect(document.querySelector<HTMLInputElement>("#linkedin-handle")!.value).toBe("asha-rao");
    submit();
    await flush();
    expect(text()).toContain("From your LinkedIn profile");
    expect(text()).toContain("Classic design");
    expect(wording()).toBeNull();
    await press("Build my resume");
    expect(built()).toMatchObject({ source: "linkedin", linkedinHandle: "asha-rao", templateId: "classic" });
    expect(built().enhance).toBeUndefined();
  });

  it("LinkedIn: a link typed letter by letter works too", async () => {
    await open();
    await press("Import from LinkedIn");
    const box = () => document.querySelector<HTMLInputElement>("#linkedin-handle")!;
    for (const letter of "https://www.linkedin.com/in/asha-rao/") type("#linkedin-handle", box().value + letter);
    submit();
    await flush();
    expect(text()).toContain("From your LinkedIn profile");
    expect(text()).toContain("asha-rao");
    expect(text()).not.toContain("asha-rao/");
  });

  it("AI chat: its answers are kept when they go back", async () => {
    await open();
    await press("Build it with AI");
    expect(text()).toContain("How do you want to answer?");
    await press("Type in chat");
    await press("finish chat");
    expect(text()).toContain("From your chat");
    await press(/^\s*Back$/);
    await press("Go on with the answers you gave");
    await press("Build my resume");
    expect(built()).toMatchObject({ source: "chat", chatProfile: { personalInfo: { fullName: "Chat Person" } }, templateId: "classic" });
  });

  it("the sample opens the editor straight away in Classic", async () => {
    await open();
    await press("Start with a sample resume");
    expect(h.loadDummy).toHaveBeenCalledWith("classic");
    expect(h.build).not.toHaveBeenCalled();
    expect(h.create.mock.calls[0]![1].templateId).toBe("classic");
    expect(h.push).toHaveBeenCalledWith("/dashboard/resumes/res_new/edit");
  });

  it("Classic turned off: the first design there is", async () => {
    h.templates = h.templates.filter((t) => t.id !== "classic");
    await open();
    await press("Start with a sample resume");
    expect(h.create.mock.calls[0]![1].templateId).toBe("harvard");
  });
});

describe("links that decide something", () => {
  it("a design from the resume list is used, shown and not changed here", async () => {
    await open("template=harvard&skipTemplate=true");
    await choosePdf();
    await readingDone();
    expect(text()).toContain("Harvard design");
    expect(text()).toContain("The design you picked");
    expect(() => button("Change design")).toThrow();
    expect(h.closest).not.toHaveBeenCalled();
    await press("Build my resume");
    expect(built().templateId).toBe("harvard");
  });

  it("the hackathon keeps its own start, and builds by itself without a job", async () => {
    h.capture.mockReturnValue({ title: "Growth Analyst", jobDescription: JOB });
    await open("hk=1");
    expect(text()).toContain("Let's build your hackathon resume");
    expect(text()).not.toContain("How do you want to start?");
    await press("Import from LinkedIn");
    type("#linkedin-handle", "asha-rao");
    await press("Continue");
    await flush();
    expect(h.build).toHaveBeenCalledTimes(1);
    expect(built()).toMatchObject({ source: "linkedin", templateId: "harvard" });
    expect(built().jobDescription).toBeUndefined();
  });

  it("the hackathon build fails once: no endless tries, a button to try again", async () => {
    h.build.mockRejectedValueOnce(new Error("The AI is busy"));
    await open("hk=1");
    await press("Import from LinkedIn");
    type("#linkedin-handle", "asha-rao");
    await press("Continue");
    await flush();
    await press("Dismiss error");
    expect(h.build).toHaveBeenCalledTimes(1);
    await press("Build my resume");
    expect(h.create).toHaveBeenCalledTimes(1);
  });

  it("an institute without the AI writer: only an upload or the sample, word for word, no job", async () => {
    h.aiOff = true;
    h.capture.mockReturnValue({ title: "Growth Analyst", jobDescription: JOB });
    await open();
    expect(text()).not.toMatch(/LinkedIn|with AI/);
    await choosePdf();
    await readingDone();
    expect(wording()).toBeNull();
    expect(text()).not.toMatch(/Target job|Growth Analyst/);
    await press("Build my resume");
    expect(built()).toMatchObject({ enhance: false });
    expect(built().jobDescription).toBeUndefined();
  });
});
