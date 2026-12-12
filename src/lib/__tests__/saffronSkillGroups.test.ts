// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { saffronSkillGroups } from "../saffronSkillGroups";

describe("Saffron Line skills", () => {
  it("invents no headings for a plain list", () => {
    expect(saffronSkillGroups(["Tally", "GST", "MS Excel", "SAP", "Payroll"])).toEqual([
      { label: "", value: "Tally, GST, MS Excel, SAP, Payroll" },
    ]);
  });

  it("keeps the skills that have no heading next to the ones that do", () => {
    expect(saffronSkillGroups("<ul><li>Tools: Figma, Jira</li><li>Public speaking</li><li>Excel</li></ul>")).toEqual([
      { label: "Tools", value: "Figma, Jira" },
      { label: "", value: "Public speaking, Excel" },
    ]);
    expect(saffronSkillGroups(["Languages: Java, Go", "Docker"])).toEqual([
      { label: "Languages", value: "Java, Go" },
      { label: "", value: "Docker" },
    ]);
  });

  it("never drops Skills", () => {
    expect(saffronSkillGroups("Java, Python, R&amp;D")).toEqual([{ label: "", value: "Java, Python, R&D" }]);
    expect(saffronSkillGroups("<p><strong>Cloud:</strong> AWS<br>Kafka</p>")).toEqual([
      { label: "Cloud", value: "AWS" },
      { label: "", value: "Kafka" },
    ]);
    expect(saffronSkillGroups({ programmingLanguages: ["Java"], Databases: "Postgres" })).toEqual([
      { label: "Programming Languages", value: "Java" },
      { label: "Databases", value: "Postgres" },
    ]);
    expect(saffronSkillGroups("")).toEqual([]);
    expect(saffronSkillGroups(undefined)).toEqual([]);
  });
});
