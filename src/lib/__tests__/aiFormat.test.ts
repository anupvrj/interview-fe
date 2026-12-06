// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { marksOf, normalizePastedHtml, pastedToHtml, plainTextToHtml, rebuildLike, withMarks } from "../aiFormat";

describe("rebuildLike: AI lines keep the field's shape", () => {
  it("a numbered list stays numbered, bullets stay bullets", () => {
    expect(rebuildLike("<ol><li>a</li><li>b</li></ol>", ["One", "Two"])).toBe("<ol><li>One</li><li>Two</li></ol>");
    expect(rebuildLike("<ul><li>a</li></ul>", ["One", "Two"])).toBe("<ul><li>One</li><li>Two</li></ul>");
  });

  it("paragraphs stay paragraphs, and an empty field uses the fallback", () => {
    expect(rebuildLike("<p>a</p><p>b</p>", ["One", "Two"])).toBe("<p>One</p><p>Two</p>");
    expect(rebuildLike("", ["Summary"], "paragraphs")).toBe("<p>Summary</p>");
    expect(rebuildLike("", ["Did X", "Did Y"])).toBe("<ul><li>Did X</li><li>Did Y</li></ul>");
  });

  it("puts bold and links back on words that are still there", () => {
    const html = '<ul><li>Cut cost by <strong>38%</strong> on <a href="https://x.dev">Delta Lake</a></li></ul>';
    expect(rebuildLike(html, ["Moved to Delta Lake, cutting cost by 38%"])).toBe(
      '<ul><li>Moved to <a href="https://x.dev">Delta Lake</a>, cutting cost by <strong>38%</strong></li></ul>',
    );
  });

  it("keeps alignment and escapes text", () => {
    expect(rebuildLike('<p style="text-align: center">a</p>', ["R&D <team>"])).toBe('<p style="text-align: center">R&amp;D &lt;team&gt;</p>');
  });
});

describe("withMarks", () => {
  it("only marks whole words, first match, never a crossing span", () => {
    expect(withMarks("Java and JavaScript", [{ text: "Java", tag: "strong" }])).toBe("<strong>Java</strong> and JavaScript");
    expect(withMarks("Built Kafka Streams", marksOf("<b>Kafka Streams</b> <i>Streams</i>"))).toBe("Built <strong>Kafka <em>Streams</em></strong>");
  });
});

describe("paste", () => {
  it("plain text from a PDF: bullets, numbers, wrapped lines and paragraphs", () => {
    const text = "Summary line one\ncontinues here.\nSecond paragraph.\n\n• Built pipelines for\nretail clients\n• Ran reviews\n1. First\n2. Second";
    expect(plainTextToHtml(text)).toBe(
      "<p>Summary line one continues here.</p><p>Second paragraph.</p><ul><li>Built pipelines for retail clients</li><li>Ran reviews</li></ul><ol><li>First</li><li>Second</li></ol>",
    );
  });

  it("Google Docs / web HTML: styles become tags, headings become bold paragraphs, fonts go", () => {
    const html =
      '<b style="font-weight:normal" id="docs-internal"><h2 style="font-family:Arial">Skills</h2><p><span style="font-weight:700;color:red">Led</span> the <span style="font-style:italic">team</span></p><ul><li style="font-size:14pt">One</li></ul></b>';
    const out = normalizePastedHtml(html);
    expect(out).toContain("<p><strong>Skills</strong></p>");
    expect(out).toContain("<strong>Led</strong>");
    expect(out).toContain("<em>team</em>");
    expect(out).toContain("<li");
    expect(out).not.toContain("<h2");
  });

  it("Word list paragraphs become a real list", () => {
    const html =
      '<p class="MsoListParagraphCxSpFirst"><span style="mso-list:Ignore">·<span>&nbsp;&nbsp;</span></span>First</p><p class="MsoListParagraphCxSpLast"><span style="mso-list:Ignore">·<span>&nbsp;</span></span>Second</p>';
    expect(normalizePastedHtml(html).replace(/\s+/g, " ")).toBe("<ul><li>First</li><li>Second</li></ul>");
  });

  it("a short single line pastes as plain text", () => {
    expect(pastedToHtml("", "just words")).toBeNull();
    expect(pastedToHtml("", "a\nb")).toBe("<p>a b</p>");
  });
});
