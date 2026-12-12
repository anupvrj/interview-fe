import { describe, expect, it } from "vitest";
import type { Resume } from "@/lib/api";
import { versionIsEmpty } from "../versionIsEmpty";

const version = (content: Record<string, unknown>, profileSummary?: string) => ({ content, profileSummary }) as unknown as Pick<Resume, "content" | "profileSummary">;

describe("versionIsEmpty", () => {
  it("a new resume's first save: a name, blank entries", () => {
    expect(
      versionIsEmpty(
        version({
          personalInfo: { fullName: "A", email: "a@example.com" },
          experience: [{ id: "exp_1", company: "", description: "<ul><li><br></li></ul>", current: false }],
          skills: [],
          customSections: [{ id: "custom_1", title: "Custom Section", content: "" }],
        }, "<p>&nbsp;</p>"),
      ),
    ).toBe(true);
    expect(versionIsEmpty({ content: undefined, profileSummary: undefined } as never)).toBe(true);
  });

  it("anything written makes it a version", () => {
    expect(versionIsEmpty(version({ skills: ["Go"] }))).toBe(false);
    expect(versionIsEmpty(version({}, "Engineer"))).toBe(false);
    expect(versionIsEmpty(version({ education: [{ id: "1", degree: "B.Tech" }] }))).toBe(false);
    expect(versionIsEmpty(version({ customSections: [{ id: "c", title: "T", content: "x" }] }))).toBe(false);
  });
});
