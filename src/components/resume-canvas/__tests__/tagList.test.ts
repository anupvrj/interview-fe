// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { parseTags, serialiseTags } from "../TagListPopover";

describe("skill tags keep the stored shape", () => {
  it("arrays", () => {
    const { tags, shape } = parseTags(["Go", " Java ", ""]);
    expect(tags).toEqual(["Go", "Java"]);
    expect(serialiseTags([...tags, "Kafka"], shape)).toEqual(["Go", "Java", "Kafka"]);
  });

  it("comma strings", () => {
    const { tags, shape } = parseTags("Go, Java,  SQL");
    expect(tags).toEqual(["Go", "Java", "SQL"]);
    expect(serialiseTags(tags.slice(1), shape)).toBe("Java, SQL");
  });

  it("grouped lines stay whole", () => {
    const { tags, shape } = parseTags("Languages: Go, Java\nCloud: AWS, GCP");
    expect(tags).toEqual(["Languages: Go, Java", "Cloud: AWS, GCP"]);
    expect(serialiseTags(tags, shape)).toBe("Languages: Go, Java\nCloud: AWS, GCP");
  });

  it("HTML lists round-trip and escape", () => {
    const { tags, shape } = parseTags("<ul><li>R&amp;D</li><li><b>Go</b></li></ul>");
    expect(tags).toEqual(["R&D", "Go"]);
    expect(serialiseTags([...tags, "A<B"], shape)).toBe("<ul><li>R&amp;D</li><li>Go</li><li>A&lt;B</li></ul>");
  });

  it("one bullet holding a comma list edits as separate items and keeps its look", () => {
    const { tags, shape } = parseTags("<ul><li>Open-source contribution, System design</li></ul>");
    expect(tags).toEqual(["Open-source contribution", "System design"]);
    expect(serialiseTags([...tags, "Chess"], shape)).toBe("<ul><li>Open-source contribution, System design, Chess</li></ul>");
  });

  it("skills kept in groups show every group's items, so adding one keeps them", () => {
    const { tags, shape } = parseTags({ technical: ["Go", "SQL"], soft: "Teamwork, Writing" });
    expect(tags).toEqual(["Go", "SQL", "Teamwork", "Writing"]);
    expect(serialiseTags([...tags, "Java"], shape)).toEqual(["Go", "SQL", "Teamwork", "Writing", "Java"]);
  });

  it("groups stay groups: a paragraph each, with their bold", () => {
    const raw = "<p><strong>Cloud:</strong> AWS, GCP</p><p><strong>Languages:</strong> Go &amp; Java</p>";
    const { tags, shape } = parseTags(raw);
    expect(tags).toEqual(["Cloud: AWS, GCP", "Languages: Go & Java"]);
    expect(serialiseTags([...tags, "Tools: <Git>"], shape, raw)).toBe(`${raw}<p>Tools: &lt;Git&gt;</p>`);
    expect(serialiseTags(["Cloud: AWS"], shape, raw)).toBe("<p>Cloud: AWS</p>");
  });

  it("headings between bullet lists stay where they are", () => {
    const raw = "<p><strong>Cloud</strong></p><ul><li>AWS</li><li><em>GCP</em></li></ul><p><strong>Languages</strong></p><ul><li>Go</li></ul>";
    const { tags, shape } = parseTags(raw);
    expect(tags).toEqual(["Cloud", "AWS", "GCP", "Languages", "Go"]);
    expect(serialiseTags([...tags, "Java"], shape, raw)).toBe(raw.replace("<li>Go</li>", "<li>Go</li><li>Java</li>"));
  });

  it("bold words in a comma list stay bold", () => {
    const raw = "<p><strong>Go</strong>, Java</p>";
    const { tags, shape } = parseTags(raw);
    expect(serialiseTags([...tags, "SQL"], shape, raw)).toBe("<p><strong>Go</strong>, Java, SQL</p>");
  });

  it("skills stored by group go back into their groups", () => {
    const raw = { technical: ["Go", "SQL"], soft: "Teamwork, Writing" };
    const { tags, shape } = parseTags(raw);
    expect(serialiseTags([...tags.filter((t) => t !== "Writing"), "Java"], shape, raw)).toEqual({ technical: ["Go", "SQL", "Java"], soft: "Teamwork" });
    expect(serialiseTags([], shape, raw)).toEqual([]);
  });

  it("&nbsp; is a space", () => {
    expect(parseTags("<p>Go,&nbsp;Java</p>").tags).toEqual(["Go", "Java"]);
    expect(parseTags("<div><ul><li>Problem&nbsp;solving</li><li><p>Go</p></li></ul></div>").tags).toEqual(["Problem solving", "Go"]);
  });
});
