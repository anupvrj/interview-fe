// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api", () => ({ resumeApi: {} }));
vi.mock("../templateLoader", () => ({ publishedTemplateOverrides: async () => null, TemplateLoader: {} }));

import { fetchTemplateCssForPdf } from "../resume-pdf-export";

afterEach(() => vi.unstubAllGlobals());

describe("the stylesheet the PDF is made with", () => {
  it("starts with the design's font import, so the font loads", async () => {
    const font = "@import url('https://fonts.googleapis.com/css2?family=Zilla+Slab:wght@400;700&display=swap');";
    vi.stubGlobal("fetch", async () => new Response(`/* Classic */\n${font}\n.classic-template { color: #000; }`));
    const css = await fetchTemplateCssForPdf("classic");
    expect(css.indexOf(font)).toBeLessThan(css.indexOf("{"));
    expect(css.split("Zilla+Slab:wght@400;700").length).toBe(2);
    expect(css).toContain(".classic-template { color: #000; }");
  });
});
