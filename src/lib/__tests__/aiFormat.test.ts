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

  it("a list's new lines leave the words around it alone", () => {
    expect(rebuildLike("<p>Team of <strong>six</strong>.</p><ol><li>a</li><li>b</li></ol><p>Left in 2022.</p>", ["One", "Two", "Three"])).toBe(
      "<p>Team of <strong>six</strong>.</p><ol><li>One</li><li>Two</li><li>Three</li></ol><p>Left in 2022.</p>",
    );
    expect(rebuildLike("<p>App</p><ul><li>a</li><li>b</li></ul><p>Site</p><ul><li>c</li></ul>", ["A", "B", "C", "D"])).toBe(
      "<p>App</p><ul><li>A</li><li>B</li></ul><p>Site</p><ul><li>C</li><li>D</li></ul>",
    );
  });

  it("lines outside any paragraph stay on their own lines", () => {
    expect(rebuildLike("a<br>b", ["One", "Two"])).toBe("One<br>Two");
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

  it("separate short lines stay separate; a wrapped one is joined", () => {
    expect(plainTextToHtml("Built the order API\nLed a team of 4\n2 launches in a year")).toBe(
      "<p>Built the order API</p><p>Led a team of 4</p><p>2 launches in a year</p>",
    );
    expect(plainTextToHtml("Ran paid search and social campaigns for three retail brands in India and the\nUAE, and kept the cost per lead flat")).toBe(
      "<p>Ran paid search and social campaigns for three retail brands in India and the UAE, and kept the cost per lead flat</p>",
    );
  });

  it("Word bullets and numbers lose their marker", () => {
    const item = (marker: string, text: string) =>
      `<p class=MsoListParagraphCxSpMiddle style='text-indent:-.25in;mso-list:l0 level1 lfo1'><![if !supportLists]><span style='font-family:Symbol'><span style='mso-list:Ignore'>${marker}<span style='font:7.0pt "Times New Roman"'>&nbsp;&nbsp;&nbsp; </span></span></span><![endif]>${text}<o:p></o:p></p>`;
    expect(normalizePastedHtml(item("·", "Built the API") + item("·", "Led a <b>team</b>")).replace(/<\/?o:p>/g, "")).toBe(
      "<ul><li>Built the API</li><li>Led a <b>team</b></li></ul>",
    );
    expect(normalizePastedHtml(item("\uf0b7", "Built the API")).replace(/<\/?o:p>/g, "")).toBe("<ul><li>Built the API</li></ul>");
    expect(normalizePastedHtml(item("1.", "Built the API") + item("2.", "Led")).replace(/<\/?o:p>/g, "")).toBe("<ol><li>Built the API</li><li>Led</li></ol>");
  });
});
