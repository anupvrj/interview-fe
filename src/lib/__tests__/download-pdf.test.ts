import { describe, expect, it } from "vitest";
import {
  resumePdfFilenameFromResume,
  resumeTitleFromDownload,
  sanitizeDownloadFilename,
  sanitizePdfFilename,
} from "../download-pdf";

describe("resumePdfFilenameFromResume", () => {
  const personalInfo = { fullName: "Anup Kumar", portfolio: "Sr. Software Development Engineer (SDE 4)" };

  it("is 'Name - Role' from the candidate's name and professional title", () => {
    expect(resumePdfFilenameFromResume({ title: "My Resume", content: { personalInfo } })).toBe(
      "Anup Kumar - Sr. Software Development Engineer (SDE 4).pdf",
    );
    // A title the user typed doesn't replace their name.
    expect(resumePdfFilenameFromResume({ title: "Backend Engineer Resume", content: { personalInfo } })).toBe(
      "Anup Kumar - Sr. Software Development Engineer (SDE 4).pdf",
    );
  });

  it("adds the company (and the job's role) when the resume was tailored to a job", () => {
    expect(
      resumePdfFilenameFromResume({
        title: "Staff Software Engineer (Typescript, Javascript, Nodejs) · Walmart Global Tech",
        content: { personalInfo },
      }),
    ).toBe("Anup Kumar - Staff Software Engineer (Typescript, Javascript, Nodejs) - Walmart Global Tech.pdf");
  });

  it("uses the job and company of the job description the resume was scored against", () => {
    expect(
      resumePdfFilenameFromResume({
        title: "My Resume",
        atsFeedback: { version: 3, jobMatch: { jobTitle: "Backend Engineer", companyName: "Razorpay" } },
        content: { personalInfo },
      }),
    ).toBe("Anup Kumar - Backend Engineer - Razorpay.pdf");
    // A job without a named company keeps the candidate's own title.
    expect(
      resumePdfFilenameFromResume({ title: "My Resume", atsFeedback: { jobMatch: { jobTitle: "Backend Engineer" } }, content: { personalInfo } }),
    ).toBe("Anup Kumar - Sr. Software Development Engineer (SDE 4).pdf");
  });

  it("is just the name when there is no role", () => {
    expect(resumePdfFilenameFromResume({ title: "My Resume", content: { personalInfo: { fullName: "Aditya V. Raman" } } })).toBe(
      "Aditya V. Raman.pdf",
    );
  });

  it("without a name: a real title, else the role, else 'resume'", () => {
    expect(resumePdfFilenameFromResume({ title: "Backend Engineer CV", content: { personalInfo: {} } })).toBe("Backend Engineer CV.pdf");
    expect(resumePdfFilenameFromResume({ title: "Resume (2)", content: { personalInfo: { portfolio: "Data Scientist" } } })).toBe(
      "Data Scientist.pdf",
    );
    expect(resumePdfFilenameFromResume({ title: "My Resume", content: { personalInfo: {} } })).toBe("resume.pdf");
  });
});

describe("resumeTitleFromDownload", () => {
  const content = { personalInfo: { fullName: "Asha Rao", portfolio: "Data Analyst" } };
  const after = (title: string, file?: string) => {
    const resume = { title, content };
    return resumeTitleFromDownload(resume, file ?? resumePdfFilenameFromResume(resume));
  };

  it("gives 'My Resume' the name of the file", () => {
    expect(after("My Resume")).toBe("Asha Rao - Data Analyst");
    expect(after("Untitled")).toBe("Asha Rao - Data Analyst");
    expect(after("My Resume", "Asha for Razorpay.docx")).toBe("Asha for Razorpay");
  });

  it("keeps a name they chose, unless they typed another one for the file", () => {
    expect(after("Razorpay version 2")).toBeNull();
    expect(after("Data Analyst · Razorpay")).toBeNull();
    expect(after("Razorpay version 2", "Asha final")).toBe("Asha final");
  });

  it("updates the name an earlier download gave it", () => {
    expect(after("Asha Rao - Data Anlyst")).toBe("Asha Rao - Data Analyst");
    expect(after("Asha Rao")).toBe("Asha Rao - Data Analyst");
    expect(after("Asha Rao - Data Analyst")).toBeNull();
  });

  it("never takes a name that says nothing", () => {
    expect(resumeTitleFromDownload({ title: "My Resume", content: { personalInfo: {} } }, "resume.pdf")).toBeNull();
  });
});

describe("sanitizeDownloadFilename", () => {
  it("keeps spaces and dashes, drops bullets and characters file systems reject", () => {
    expect(sanitizePdfFilename("• Staff  Engineer • Acme / India: 2026")).toBe("Staff Engineer Acme India 2026.pdf");
  });

  it("ends with exactly one extension (a typed '.pdf' isn't doubled)", () => {
    expect(sanitizePdfFilename("Priya Sharma - SDE.pdf")).toBe("Priya Sharma - SDE.pdf");
    expect(sanitizePdfFilename("Priya Sharma.pdf.pdf")).toBe("Priya Sharma.pdf");
    expect(sanitizeDownloadFilename("Priya Sharma.pdf", "txt")).toBe("Priya Sharma.txt");
  });

  it("supports Word files: one .docx, never .docx.pdf", () => {
    expect(sanitizeDownloadFilename("Riya Test.docx", "docx")).toBe("Riya Test.docx");
    expect(sanitizeDownloadFilename("Riya Test.pdf", "docx")).toBe("Riya Test.docx");
  });

  it("falls back to 'resume' when nothing is left", () => {
    expect(sanitizePdfFilename("  /// ")).toBe("resume.pdf");
  });
});
