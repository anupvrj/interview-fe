import { describe, expect, it } from "vitest";
import type { AcademicItem, AcademicLevel } from "@/lib/b2b/api";
import {
  LEVELS,
  NO_PARENT,
  autoMapColumns,
  batchAcademicOptions,
  buildImportRows,
  canDelete,
  escapeCsvCell,
  filterItems,
  parseCsv,
  parseCsvTable,
  pruneAcademicSelection,
  relativeTime,
  suggestCode,
  toCsv,
} from "../model";

let seq = 0;
function item(level: AcademicLevel, name: string, extra: Partial<AcademicItem> = {}): AcademicItem {
  seq++;
  return {
    id: extra.id ?? `i${seq}`,
    level,
    name,
    code: extra.code ?? name.slice(0, 3).toUpperCase(),
    parentId: null,
    status: "active",
    order: 0,
    notes: null,
    updatedAt: "2026-11-01T00:00:00.000Z",
    usage: { batches: 0, students: 0 },
    children: 0,
    ...extra,
  };
}

describe("CSV parsing", () => {
  it("handles quotes, commas inside quotes and escaped quotes", () => {
    expect(parseCsv('name,code\n"Electronics, Comms",EC\n"The ""Best"" Dept",BD')).toEqual([
      ["name", "code"],
      ["Electronics, Comms", "EC"],
      ['The "Best" Dept', "BD"],
    ]);
  });
  it("handles CRLF, lone CR, a BOM, blank lines and a trailing newline", () => {
    expect(parseCsv("﻿name,code\r\nB.Tech,BT\r\n\r\nMBA,MBA\rBCA,BCA\r\n")).toEqual([
      ["name", "code"],
      ["B.Tech", "BT"],
      ["MBA", "MBA"],
      ["BCA", "BCA"],
    ]);
  });
  it("keeps newlines inside quoted fields and empty trailing cells", () => {
    expect(parseCsv('a,b,c\n"line1\nline2",,\n')).toEqual([
      ["a", "b", "c"],
      ["line1\nline2", "", ""],
    ]);
  });
  it("splits header and trims cells", () => {
    expect(parseCsvTable(" Name , Code \n Civil , CE ")).toEqual({ headers: ["Name", "Code"], rows: [["Civil", "CE"]] });
  });
});

describe("column matching and import rows", () => {
  it("maps name, code and the parent level's column", () => {
    expect(autoMapColumns(["Name", "Short code", "Degree"], "departments")).toEqual({ name: 0, code: 1, parent: 2 });
    expect(autoMapColumns(["code", "parent", "name"], "specialisations")).toEqual({ name: 2, code: 0, parent: 1 });
    expect(autoMapColumns(["name", "code", "parent"], "degrees").parent).toBe(-1);
  });
  it("builds rows, dropping empty optional cells", () => {
    expect(buildImportRows([["CSE", "", "B.Tech"], ["ME", "ME", ""]], { name: 0, code: 1, parent: 2 })).toEqual([
      { name: "CSE", parent: "B.Tech" },
      { name: "ME", code: "ME" },
    ]);
  });
});

describe("short code suggestion", () => {
  it("uses initials and skips small words", () => {
    expect(suggestCode("Mechanical Engineering")).toBe("ME");
    expect(suggestCode("Electronics and Communication Engineering")).toBe("ECE");
    expect(suggestCode("Data Science & AI")).toBe("DSAI");
  });
  it("keeps single words short and readable", () => {
    expect(suggestCode("B.Tech")).toBe("BTECH");
    expect(suggestCode("2026-27")).toBe("2026-27");
    expect(suggestCode("a")).toBe("A");
    expect(suggestCode("   ")).toBe("");
  });
  it("adds a number when the code is taken", () => {
    expect(suggestCode("Mechanical Engineering", ["me"])).toBe("ME2");
    expect(suggestCode("Mechanical Engineering", ["ME", "ME2"])).toBe("ME3");
  });
});

describe("Excel-safe export", () => {
  it("neutralises formula-looking cells", () => {
    expect(escapeCsvCell("=SUM(A1)")).toBe("'=SUM(A1)");
    expect(escapeCsvCell("+91")).toBe("'+91");
    expect(escapeCsvCell("-1")).toBe("'-1");
    expect(escapeCsvCell("@cmd")).toBe("'@cmd");
    expect(escapeCsvCell("2026-27")).toBe("2026-27");
  });
  it("quotes commas, quotes and newlines", () => {
    expect(escapeCsvCell('a,"b"')).toBe('"a,""b"""');
    expect(escapeCsvCell("=1,2")).toBe("\"'=1,2\"");
    expect(escapeCsvCell(null)).toBe("");
    expect(escapeCsvCell(12)).toBe("12");
  });
  it("starts with a BOM and uses CRLF", () => {
    expect(toCsv([["name", "code"], ["CSE", "CS"]])).toBe("﻿name,code\r\nCSE,CS\r\n");
  });
  it("round-trips through the parser", () => {
    const rows = [["name", "note"], ['Dept "X", main', "line1\nline2"]];
    expect(parseCsv(toCsv(rows))).toEqual(rows);
  });
});

describe("client filtering", () => {
  const btech = item("degrees", "B.Tech", { id: "d1" });
  const cse = item("departments", "Computer Science", { id: "c1", code: "CSE", parentId: "d1", order: 2 });
  const me = item("departments", "Mechanical Engineering", { id: "m1", code: "ME", parentId: "d1", order: 1, status: "archived" });
  const mba = item("departments", "Finance", { id: "f1", code: "FIN", parentId: "d2", order: 3 });
  const all = [btech, cse, me, mba];

  it("filters by level and status, sorted by order", () => {
    expect(filterItems(all, "departments", { q: "", parentId: "", status: "active" }).map((i) => i.id)).toEqual(["c1", "f1"]);
    expect(filterItems(all, "departments", { q: "", parentId: "", status: "all" }).map((i) => i.id)).toEqual(["m1", "c1", "f1"]);
    expect(filterItems(all, "departments", { q: "", parentId: "", status: "archived" }).map((i) => i.id)).toEqual(["m1"]);
  });
  it("searches name or code, case-insensitively", () => {
    expect(filterItems(all, "departments", { q: "cse", parentId: "", status: "all" }).map((i) => i.id)).toEqual(["c1"]);
    expect(filterItems(all, "departments", { q: "mech", parentId: "", status: "all" }).map((i) => i.id)).toEqual(["m1"]);
  });
  it("filters by parent, including 'no parent'", () => {
    expect(filterItems(all, "departments", { q: "", parentId: "d1", status: "all" }).map((i) => i.id)).toEqual(["m1", "c1"]);
    const secs = [item("sections", "A", { id: "s1" }), item("sections", "B", { id: "s2", parentId: "c1" })];
    expect(filterItems(secs, "sections", { q: "", parentId: NO_PARENT, status: "all" }).map((i) => i.id)).toEqual(["s1"]);
  });
  it("only allows delete when unused and empty", () => {
    expect(canDelete(mba, all)).toBe(true);
    expect(canDelete(btech, all)).toBe(false); // departments sit under it
    expect(canDelete({ ...mba, usage: { students: 3, batches: 0 } }, all)).toBe(false);
    expect(canDelete({ ...mba, children: 1 }, all)).toBe(false);
  });
});

describe("relative time", () => {
  const now = new Date("2026-12-03T12:00:00Z");
  it("reads naturally", () => {
    expect(relativeTime("2026-12-03T11:59:30Z", now)).toBe("just now");
    expect(relativeTime("2026-12-03T11:40:00Z", now)).toBe("20 min ago");
    expect(relativeTime("2026-12-03T07:00:00Z", now)).toBe("5 h ago");
    expect(relativeTime("2026-12-02T10:00:00Z", now)).toBe("yesterday");
    expect(relativeTime("2026-11-29T10:00:00Z", now)).toBe("4 days ago");
    expect(relativeTime("2026-10-12T10:00:00Z", now)).toBe("12 Oct 2026");
  });
});

describe("academic year presets", () => {
  it("offers the last three academic years", () => {
    expect(LEVELS.academicYears.presets(new Date("2026-12-03"))).toEqual(["2024-25", "2025-26", "2026-27"]);
  });
});

describe("batch form linked lists", () => {
  const btech = item("degrees", "B.Tech", { id: "d1" });
  const mba = item("degrees", "MBA", { id: "d2" });
  const cse = item("departments", "Computer Science", { id: "c1", parentId: "d1" });
  const mech = item("departments", "Mechanical Engineering", { id: "m1", parentId: "d1" });
  const fin = item("departments", "Finance", { id: "f1", parentId: "d2" });
  const old = item("departments", "Old Dept", { id: "o1", parentId: "d1", status: "archived" });
  const ds = item("specialisations", "Data Science", { id: "s1", parentId: "c1" });
  const thermo = item("specialisations", "Thermal", { id: "s2", parentId: "m1" });
  const secA = item("sections", "A", { id: "x1" });
  const secB = item("sections", "B", { id: "x2", parentId: "c1" });
  const secC = item("sections", "C", { id: "x3", parentId: "m1" });
  const year = item("academicYears", "2026-27", { id: "y1" });
  const items = [btech, mba, cse, mech, fin, old, ds, thermo, secA, secB, secC, year];
  const empty = { degree: "", department: "", specialisation: "", section: "", academicYear: "" };
  const values = (o: { value: string }[]) => o.map((x) => x.value);

  it("offers everything active when nothing is picked", () => {
    const o = batchAcademicOptions(items, empty);
    expect(values(o.degree)).toEqual(["B.Tech", "MBA"]);
    expect(values(o.department)).toEqual(["Computer Science", "Finance", "Mechanical Engineering"]);
    expect(values(o.section)).toEqual(["A", "B", "C"]);
    expect(values(o.academicYear)).toEqual(["2026-27"]);
  });
  it("narrows departments by degree, then specialisations and sections by department", () => {
    const o = batchAcademicOptions(items, { ...empty, degree: "B.Tech", department: "Computer Science" });
    expect(values(o.department)).toEqual(["Computer Science", "Mechanical Engineering"]);
    expect(values(o.specialisation)).toEqual(["Data Science"]);
    expect(values(o.section)).toEqual(["A", "B"]);
  });
  it("always offers items with no parent (copied from the old plain lists)", () => {
    const legacyDept = item("departments", "Civil", { id: "lg1" });
    const legacySpec = item("specialisations", "Robotics", { id: "lg2" });
    const o = batchAcademicOptions([...items, legacyDept, legacySpec], { ...empty, degree: "MBA", department: "Civil" });
    expect(values(o.department)).toEqual(["Civil", "Finance"]);
    expect(values(o.specialisation)).toEqual(["Robotics"]);
  });
  it("keeps a stored value that isn't in the list, marked", () => {
    const o = batchAcademicOptions(items, { ...empty, department: "Old Dept", section: "Z" });
    expect(o.department[0]).toEqual({ value: "Old Dept", label: "Old Dept (not in list)" });
    expect(o.section[0]).toEqual({ value: "Z", label: "Z (not in list)" });
  });
  it("matches stored values case-insensitively without a duplicate", () => {
    const o = batchAcademicOptions(items, { ...empty, degree: "b.tech" });
    expect(o.degree).toEqual([
      { value: "b.tech", label: "B.Tech" },
      { value: "MBA", label: "MBA" },
    ]);
  });
  it("clears downstream picks that no longer fit after the degree changes", () => {
    const next = pruneAcademicSelection(items, { ...empty, degree: "MBA", department: "Computer Science", specialisation: "Data Science", section: "B" });
    expect(next).toEqual({ ...empty, degree: "MBA", department: "", specialisation: "", section: "" });
    const keep = pruneAcademicSelection(items, { ...empty, degree: "B.Tech", department: "Mechanical Engineering", section: "A" });
    expect(keep.section).toBe("A");
    expect(keep.department).toBe("Mechanical Engineering");
  });
  it("leaves free-typed values alone", () => {
    expect(pruneAcademicSelection(items, { ...empty, degree: "MBA", department: "Legacy" }).department).toBe("Legacy");
  });
});
