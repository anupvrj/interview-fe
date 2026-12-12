import { beforeEach, describe, expect, it, vi } from "vitest";

const getDocument = vi.fn();
vi.mock("pdfjs-dist/legacy/build/pdf.mjs", () => ({ GlobalWorkerOptions: {}, getDocument: (...a: unknown[]) => getDocument(...a) }));
const extractResumeText = vi.fn();
vi.mock("@/lib/api", () => ({ userApi: { extractResumeText: (...a: unknown[]) => extractResumeText(...a) } }));

// eslint-disable-next-line import/first
import { extractTextFromPDF, linesFromPdfTextItems, PdfHasNoTextError } from "../pdf-utils";

const file = new File([new Uint8Array([37, 80, 68, 70])], "resume.pdf", { type: "application/pdf" });
const pdfWithText = (pages: string[]) => ({
  promise: Promise.resolve({
    numPages: pages.length,
    getPage: async (i: number) => ({ getTextContent: async () => ({ items: pages[i - 1] ? [{ str: pages[i - 1] }] : [] }) }),
  }),
});

describe("extractTextFromPDF", () => {
  beforeEach(() => {
    getDocument.mockReset();
    extractResumeText.mockReset();
  });

  it("reads text in the browser and doesn't call the server", async () => {
    getDocument.mockReturnValue(pdfWithText(["Anup Kumar", "Engineer"]));
    expect(await extractTextFromPDF(file)).toBe("Anup Kumar\nEngineer");
    expect(extractResumeText).not.toHaveBeenCalled();
  });

  it("browser can't read it (in-app browser): falls back to the server", async () => {
    getDocument.mockImplementation(() => {
      throw new TypeError("Promise.withResolvers is not a function");
    });
    extractResumeText.mockResolvedValue("  Text from the server  ");
    expect(await extractTextFromPDF(file)).toBe("Text from the server");
  });

  it("no text anywhere (a scan): says so clearly", async () => {
    getDocument.mockReturnValue(pdfWithText([""]));
    extractResumeText.mockRejectedValue({ response: { status: 422, data: { code: "NO_TEXT" } } });
    await expect(extractTextFromPDF(file)).rejects.toBeInstanceOf(PdfHasNoTextError);
  });

  it("browser found no text and the server is unreachable: still the scan message", async () => {
    getDocument.mockReturnValue(pdfWithText([""]));
    extractResumeText.mockRejectedValue(new Error("Network Error"));
    await expect(extractTextFromPDF(file)).rejects.toBeInstanceOf(PdfHasNoTextError);
  });

  it("both fail: a helpful message, not 'Failed to extract text'", async () => {
    getDocument.mockImplementation(() => {
      throw new Error("worker failed");
    });
    extractResumeText.mockRejectedValue({ response: { status: 401 } });
    await expect(extractTextFromPDF(file)).rejects.toThrow(/couldn't read this PDF/);
  });
});

describe("linesFromPdfTextItems", () => {
  const at = (str: string, x: number, y: number, width = str.length * 5) => ({ str, transform: [1, 0, 0, 1, x, y], width, height: 10 });

  it("keeps each line of the page on its own line", () => {
    expect(linesFromPdfTextItems([at("PUBLICATIONS", 50, 700), at("First paper", 50, 680), at("Second paper", 50, 660)])).toBe(
      "PUBLICATIONS\nFirst paper\nSecond paper",
    );
  });

  it("marks a section gap with a blank line", () => {
    expect(linesFromPdfTextItems([at("Line one", 50, 700), at("Line two", 50, 686), at("HEADING", 50, 650), at("Line three", 50, 636)])).toBe(
      "Line one\nLine two\n\nHEADING\nLine three",
    );
  });

  it("joins pieces of one line, with a space only where the page has a gap", () => {
    expect(linesFromPdfTextItems([at("Senior ", 50, 700, 35), at("Engineer", 85, 700, 40), at("2024", 300, 700, 20)])).toBe("Senior Engineer 2024");
    expect(linesFromPdfTextItems([at("Eng", 50, 700, 15), at("ineer", 65, 700, 25)])).toBe("Engineer");
  });

  it("keeps a right-aligned date on the line of the text to its left, even when the PDF draws the dates first", () => {
    expect(
      linesFromPdfTextItems([
        at("2019 – 2023", 480, 660),
        at("Jan 2024 – Present", 450, 620),
        at("EDUCATION", 50, 680),
        at("B.Tech, Delhi University", 50, 660),
        at("VOLUNTEERING", 50, 640),
        at("Teacher, Bhumi", 50, 620),
        at("Taught maths to 30 children.", 50, 606),
      ]),
    ).toBe("EDUCATION\nB.Tech, Delhi University 2019 – 2023\nVOLUNTEERING\nTeacher, Bhumi Jan 2024 – Present\nTaught maths to 30 children.");
    // Drawn just before the text it sits beside.
    expect(linesFromPdfTextItems([at("05/2022", 480, 700), at("Booking site", 50, 700), at("Built in React.", 50, 686)])).toBe(
      "Booking site 05/2022\nBuilt in React.",
    );
  });

  it("finds the line a date belongs to when it was set slightly lower", () => {
    expect(
      linesFromPdfTextItems([
        at("2020", 503, 190),
        at("2018", 503, 147),
        at("Northside College", 73, 213),
        at("Class XII", 73, 201),
        at("Southside College", 73, 164),
        at("Class X", 73, 152),
      ]).replace(/\n+/g, "\n"),
    ).toBe("Northside College\nClass XII\n2020\nSouthside College\nClass X 2018");
  });

  it("takes the place above a date along with it", () => {
    const right = (str: string, x: number, y: number) => ({ ...at(str, x, y), width: 523 - x });
    expect(
      linesFromPdfTextItems([
        right("Lucknow, India", 463, 248),
        right("Jun 2020 – May 2024", 437, 233),
        right("Mau, India", 480, 205),
        right("2020", 503, 190),
        { ...at("Northside University", 73, 249), width: 196 },
        { ...at("B. Tech", 73, 237), width: 238 },
        { ...at("Southside College", 73, 213), width: 111 },
        { ...at("Class XII", 73, 201), width: 59 },
      ]).replace(/\n+/g, "\n"),
    ).toBe("Northside University\nB. Tech\nLucknow, India\nJun 2020 – May 2024\nSouthside College\nClass XII Mau, India\n2020");
  });

  it("keeps the two columns of a two-column CV apart", () => {
    const lines = (items: Parameters<typeof linesFromPdfTextItems>[0]) => linesFromPdfTextItems(items).replace(/\n+/g, "\n");
    expect(
      lines([
        // the left column, then the right one: its dates sit level with the left column's words
        at("SKILLS", 40, 700),
        at("Python", 40, 680),
        at("Docker", 40, 660),
        at("EXPERIENCE", 220, 700),
        at("Engineer, Acme", 220, 690),
        at("Jan 2022 – Present", 220, 680),
        at("Built the order API.", 220, 660),
      ]),
    ).toBe("SKILLS\nPython\nDocker\nEXPERIENCE\nEngineer, Acme\nJan 2022 – Present\nBuilt the order API.");
    // Right-aligned dates inside the right column go with that column's text, or stay put.
    expect(
      lines([
        at("2022 – Present", 480, 690),
        at("2019", 520, 660),
        at("Python", 40, 690),
        at("Docker", 40, 660),
        at("Engineer, Acme", 220, 690),
        at("Built the order API.", 220, 676),
      ]),
    ).toBe("2019\nPython\nDocker\nEngineer, Acme 2022 – Present\nBuilt the order API.");
  });
});

describe("links in an uploaded PDF", () => {
  const item = (str: string, x: number, y: number, width: number) => ({ str, transform: [1, 0, 0, 1, x, y], width, height: 10 });
  const link = (url: string, rect: number[]) => ({ subtype: "Link", url, rect });
  const read = (items: unknown[], annotations: unknown[]) => {
    getDocument.mockReturnValue({
      promise: Promise.resolve({ numPages: 1, getPage: async () => ({ getTextContent: async () => ({ items }), getAnnotations: async () => annotations }) }),
    });
    return extractTextFromPDF(file);
  };

  it("puts each address right after the words it was on", async () => {
    expect(
      await read(
        [item("Nisha Verma", 40, 740, 90), item("LinkedIn | GitHub | Pune", 40, 720, 120), item("Booking site", 40, 700, 60), item("Live", 300, 700, 20)],
        [
          link("https://www.linkedin.com/in/nisha-verma/", [40, 717, 80, 730]),
          link("https://github.com/nishav", [95, 717, 125, 730]),
          link("https://booking.example.com", [300, 698, 320, 710]),
          link("mailto:n@example.com", [40, 738, 130, 750]),
        ],
      ),
    ).toBe(
      "Nisha Verma\nLinkedIn (https://www.linkedin.com/in/nisha-verma/) | GitHub (https://github.com/nishav) | Pune\nBooking site Live (https://booking.example.com)",
    );
  });

  it("leaves out an address that is printed already, and the second half of a link on two lines", async () => {
    expect(
      await read(
        [item("github.com/nishav", 40, 720, 90), item("Sparse Attention", 40, 700, 80), item("for Speech", 40, 686, 50)],
        [
          link("https://github.com/nishav/", [40, 717, 130, 730]),
          link("https://acl.example.org/1", [40, 698, 120, 710]),
          link("https://acl.example.org/1", [40, 684, 90, 696]),
        ],
      ),
    ).toBe("github.com/nishav\nSparse Attention (https://acl.example.org/1)\nfor Speech");
  });

  it("an icon's link goes after the nearest words on its line", async () => {
    expect(await read([item("Nisha Verma", 40, 740, 90)], [link("https://github.com/nishav", [140, 738, 150, 750]), link("https://x.com/n", [140, 400, 150, 412])])).toBe(
      "Nisha Verma (https://github.com/nishav)",
    );
  });

  it("reads the text even when the links can't be read", async () => {
    getDocument.mockReturnValue({
      promise: Promise.resolve({
        numPages: 1,
        getPage: async () => ({ getTextContent: async () => ({ items: [item("Nisha Verma", 40, 740, 90)] }), getAnnotations: async () => Promise.reject(new Error("bad annotation")) }),
      }),
    });
    expect(await extractTextFromPDF(file)).toBe("Nisha Verma");
  });
});
