/**
 * Text of a resume PDF, for the resume import, the hackathon "upload your resume" step and the
 * ATS checker.
 *
 * Read in the browser with pdf.js's legacy build (the modern build needs recent browser
 * features that in-app browsers such as Instagram's lack — uploads failed there with "Failed
 * to extract text from PDF"). If the browser still can't read it, the PDF is sent to the
 * server, which reads it and returns only the text (nothing is stored).
 */
import { userApi } from "@/lib/api";

/** No text at all: a scan or an image saved as PDF. */
export class PdfHasNoTextError extends Error {
  constructor() {
    super(
      "This PDF has no readable text — it looks like a scan or an image. Upload a PDF exported from Word or Google Docs, or build your resume by talking to AI or from LinkedIn.",
    );
    this.name = "PdfHasNoTextError";
  }
}

type PdfTextItem = { str?: string; hasEOL?: boolean; height?: number; width?: number; transform?: number[] };

type PdfLink = { subtype?: string; url?: string; rect?: number[] };

/** The same items with each link's address after the words it is on ("GitHub (https://…)"). */
function withLinkAddresses(items: PdfTextItem[], links: PdfLink[]): PdfTextItem[] {
  const printed = items.map((item) => item.str ?? "").join("").replace(/\s+/g, "").toLowerCase();
  const added = new Map<PdfTextItem, { at: number; url: string }[]>();
  const done = new Set<string>();
  for (const { subtype, url, rect } of links) {
    if (subtype !== "Link" || !url || !rect || !/^https?:/i.test(url) || done.has(url)) continue;
    if (printed.includes(url.toLowerCase().replace(/^https?:\/\/(www\.)?|\/$/g, ""))) continue;
    const [left, bottom, right, top] = rect;
    // The words under the link; for an icon, the nearest ones on its line.
    let best: { item: PdfTextItem; x: number; away: number } | undefined;
    for (const item of items) {
      const [x, y] = [item.transform?.[4], item.transform?.[5]];
      if (x === undefined || y === undefined || !item.str?.trim() || y < bottom - 2 || y > top) continue;
      const away = Math.max(0, x - right, left - (x + (item.width ?? 0)));
      if (!best || away < best.away || (away === 0 && best.away === 0)) best = { item, x, away };
    }
    if (!best) continue;
    done.add(url);
    const { item, x } = best;
    // One item can hold a whole line: the address goes after the word the link ends on.
    const str = item.str!;
    const ends = [...str.matchAll(/[\p{L}\p{N}](?![.\-_/@'’]?[\p{L}\p{N}])/gu)].map((m) => m.index + m[0].length);
    const linkEnd = item.width ? ((right - x) / item.width) * str.length : str.length;
    const at = ends.reduce((near, end) => (Math.abs(end - linkEnd) < Math.abs(near - linkEnd) ? end : near), ends[0] ?? str.length);
    added.set(item, [...(added.get(item) ?? []), { at, url }]);
  }
  return items.map((item) => {
    const addresses = added.get(item);
    if (!addresses) return item;
    const str = addresses
      .sort((a, b) => b.at - a.at)
      .reduce((text, { at, url }) => `${text.slice(0, at)} (${url})${text.slice(at)}`, item.str!);
    return { ...item, str };
  });
}

const DATE_WORDS =
  /\b(jan(uary)?|feb(ruary)?|mar(ch)?|apr(il)?|may|june?|july?|aug(ust)?|sept?(ember)?|oct(ober)?|nov(ember)?|dec(ember)?|present|current|now|ongoing|till|until|date|to)\b|[\d\s.,'’()/|–—-]/gi;
const PLACE = /^\p{Lu}[\p{L} .'’-]{1,30}, \p{Lu}[\p{L} .'’-]{1,30}$/u;
const isDate = (text: string) => /\b(19|20)\d\d\b|\bpresent\b/i.test(text) && !text.replace(DATE_WORDS, "");

/**
 * Some PDFs draw all the right-aligned dates first, so each one is read far from its job or
 * degree. The same items with each such date, and the place above it, after the text on its left. Not in a two-column
 * page, where the text on the left belongs to the other column.
 */
function withDatesBesideTheirText(items: PdfTextItem[]): PdfTextItem[] {
  type Run = { items: PdfTextItem[]; text: string; x: number; end: number; y: number; height: number };
  const runs: Run[] = [];
  for (const item of items) {
    const x = item.transform?.[4];
    const y = item.transform?.[5];
    if (x === undefined || y === undefined) return items;
    const str = item.str ?? "";
    const height = item.height || 10;
    const last = runs[runs.length - 1];
    if (last && (!str.trim() || (Math.abs(y - last.y) <= height * 0.5 && x >= last.x))) {
      last.items.push(item);
      last.text += str;
      if (str.trim()) last.end = Math.max(last.end, x + (item.width ?? 0));
    } else {
      runs.push({ items: [item], text: str, x, end: x + (item.width ?? 0), y, height });
    }
  }
  const dates = runs.filter((run) => isDate(run.text));
  for (const date of dates) {
    // A place printed right above its date ("Lucknow, India") goes with it. Right-aligned like
    // the date, or it is just the line above in a left-aligned column.
    const place = runs.find(
      (run) =>
        PLACE.test(run.text.trim()) &&
        Math.abs(run.end - date.end) <= 3 &&
        Math.abs(run.x - date.x) > 3 &&
        run.y > date.y &&
        run.y - date.y <= date.height * 2,
    );
    if (!place) continue;
    runs.splice(runs.indexOf(place), 1);
    date.items.unshift(...place.items);
    date.x = Math.min(date.x, place.x);
  }
  const words = runs.filter((run) => run.text.trim() && !dates.includes(run));
  for (const date of dates) {
    const onItsLeft = words.filter((run) => run.end <= date.x);
    const beside =
      onItsLeft.filter((run) => Math.abs(run.y - date.y) <= date.height * 0.5).sort((a, b) => b.end - a.end)[0] ??
      // Or just under it, when the date was set a line lower.
      onItsLeft.filter((run) => run.y > date.y && run.y - date.y <= date.height * 1.3).sort((a, b) => a.y - b.y || b.end - a.end)[0];
    if (!beside) continue;
    // Lines that start at one place between the two: another column begins there.
    const starts = new Map<number, Set<string>>();
    for (const run of words) {
      if (run.x <= beside.end || run.x > date.x + 1) continue;
      const start = Math.round(run.x);
      starts.set(start, (starts.get(start) ?? new Set()).add(run.text.trim()));
    }
    if ([...starts.values()].some((texts) => texts.size > 1)) continue;
    runs.splice(runs.indexOf(date), 1);
    beside.items.push(...date.items);
    beside.end = date.end;
  }
  return runs.flatMap((run) => run.items);
}

/**
 * A page's text with its lines kept. Headings, sub-headings and bullets are only told apart
 * by where they sit on the page, so running them together loses what the resume says.
 * A bigger gap than normal line spacing (a new section or entry) becomes a blank line.
 */
export function linesFromPdfTextItems(items: PdfTextItem[]): string {
  let text = "";
  let lastY: number | undefined;
  let lastEndX: number | undefined;
  let lineGap = 0;
  for (const item of withDatesBesideTheirText(items)) {
    const str = item.str ?? "";
    const y = item.transform?.[5];
    const x = item.transform?.[4];
    const height = item.height || 10;
    if (y !== undefined && lastY !== undefined && Math.abs(y - lastY) > height * 0.5) {
      const gap = Math.abs(y - lastY);
      text = text.trimEnd() + (lineGap && gap > lineGap * 1.4 ? "\n\n" : "\n");
      lineGap = lineGap ? Math.min(lineGap, gap) : gap;
      lastEndX = undefined;
    } else if (x !== undefined && lastEndX !== undefined && x - lastEndX > height * 0.15 && !/\s$/.test(text) && !/^\s/.test(str)) {
      text += " ";
    }
    text += str;
    if (y !== undefined) lastY = y;
    if (x !== undefined && item.width !== undefined) lastEndX = x + item.width;
    if (item.hasEOL && y === undefined) text = text.trimEnd() + "\n";
    if (y === undefined && !item.hasEOL && str.trim()) text += " ";
  }
  return text.trim();
}

/** Opens a PDF in the browser. */
export async function openPdfDocument(file: File) {
  const pdfjsLib = await import("pdfjs-dist/legacy/build/pdf.mjs");
  if (typeof window !== "undefined") {
    // Copied from pdfjs-dist/legacy by scripts/copy-pdf-worker.js, so it matches the library.
    pdfjsLib.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
  }
  return pdfjsLib.getDocument({
    data: await file.arrayBuffer(),
    useWorkerFetch: false,
    verbosity: 0,
  }).promise;
}

async function readInBrowser(file: File): Promise<string> {
  const pdf = await openPdfDocument(file);

  let fullText = "";
  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const textContent = await page.getTextContent();
    let links: PdfLink[] = [];
    try {
      links = (await page.getAnnotations()) as PdfLink[];
    } catch {
      /* the text alone will do */
    }
    fullText += linesFromPdfTextItems(withLinkAddresses(textContent.items as PdfTextItem[], links)) + "\n";
  }
  return fullText.trim();
}

async function readOnServer(file: File): Promise<string> {
  try {
    return (await userApi.extractResumeText(file)).trim();
  } catch (error) {
    const code = (error as { response?: { data?: { code?: string } } })?.response?.data?.code;
    if (code === "NO_TEXT") return "";
    throw error;
  }
}

export async function extractTextFromPDF(file: File): Promise<string> {
  let browserError: unknown = null;
  try {
    const text = await readInBrowser(file);
    if (text) return text;
  } catch (error) {
    browserError = error;
    console.warn("Reading the PDF in the browser failed; trying the server.", error);
  }

  try {
    const text = await readOnServer(file);
    if (text) return text;
    throw new PdfHasNoTextError();
  } catch (error) {
    if (error instanceof PdfHasNoTextError) throw error;
    // Server unreachable or not signed in: the browser said there was no text, so say that.
    if (!browserError) throw new PdfHasNoTextError();
    console.error("Reading the PDF failed in the browser and on the server.", { browserError, error });
    throw new Error(
      "We couldn't read this PDF. Try again, or open this page in Chrome or Safari, or build your resume by talking to AI or from LinkedIn.",
    );
  }
}
