/**
 * Academic structure: level metadata and pure helpers (CSV, code suggestion, filtering, the batch
 * form's linked lists). No React here so everything is unit-tested.
 */
import type { AcademicItem, AcademicLevel } from "@/lib/b2b/api";

export type LevelMeta = {
  key: AcademicLevel;
  /** Tab and card title, e.g. "Departments". */
  title: string;
  singular: string;
  plural: string;
  /** The level this one sits under (null = top level). */
  parent: AcademicLevel | null;
  /** Whether a parent must be chosen (sections may apply to every department). */
  parentRequired: boolean;
  help: string;
  /** Shown in the add panel: what can go under this item next. */
  next?: string;
  placeholder: string;
  presets: (now?: Date) => string[];
};

export const LEVELS: Record<AcademicLevel, LevelMeta> = {
  degrees: {
    key: "degrees",
    title: "Degrees",
    singular: "degree",
    plural: "degrees",
    parent: null,
    parentRequired: false,
    help: "The programmes your institute offers. Departments sit under a degree.",
    next: "After saving you can add departments under this degree from the Departments tab.",
    placeholder: "B.Tech",
    presets: () => ["B.Tech", "M.Tech", "MBA", "BCA", "MCA", "B.Sc"],
  },
  departments: {
    key: "departments",
    title: "Departments",
    singular: "department",
    plural: "departments",
    parent: "degrees",
    parentRequired: true,
    help: "Each department sits under a degree. Batches, filters and reports group students by department.",
    next: "After saving you can add specialisations under this department from the Specialisations tab.",
    placeholder: "Mechanical Engineering",
    presets: () => ["Computer Science", "Information Technology", "Electronics & Communication", "Electrical Engineering", "Mechanical Engineering", "Civil Engineering"],
  },
  specialisations: {
    key: "specialisations",
    title: "Specialisations",
    singular: "specialisation",
    plural: "specialisations",
    parent: "departments",
    parentRequired: true,
    help: "Optional tracks inside a department, such as Data Science within Computer Science.",
    placeholder: "Data Science",
    presets: () => ["Artificial Intelligence & Machine Learning", "Data Science", "Cyber Security", "Cloud Computing"],
  },
  sections: {
    key: "sections",
    title: "Sections",
    singular: "section",
    plural: "sections",
    parent: "departments",
    parentRequired: false,
    help: "Class sections. Link one to a department, or leave it open to every department.",
    placeholder: "A",
    presets: () => ["A", "B", "C", "D"],
  },
  academicYears: {
    key: "academicYears",
    title: "Academic years",
    singular: "academic year",
    plural: "academic years",
    parent: null,
    parentRequired: false,
    help: "The years batches belong to, written like 2026-27.",
    placeholder: "2026-27",
    presets: (now = new Date()) => {
      const start = (now.getMonth() >= 5 ? now.getFullYear() : now.getFullYear() - 1) - 2;
      return [0, 1, 2].map((i) => `${start + i}-${String((start + i + 1) % 100).padStart(2, "0")}`);
    },
  },
};

export const LEVEL_ORDER: AcademicLevel[] = ["degrees", "departments", "specialisations", "sections", "academicYears"];

export const isLevel = (v: string | null | undefined): v is AcademicLevel => !!v && (LEVEL_ORDER as string[]).includes(v);

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
export const plural = (n: number, meta: Pick<LevelMeta, "singular" | "plural">) => `${n.toLocaleString("en-IN")} ${n === 1 ? meta.singular : meta.plural}`;
export const titleCase = cap;

// ---------- short code suggestion ----------

const STOP = new Set(["and", "of", "the", "in", "for", "with", "&", "to", "a", "an"]);

/**
 * A short code from a name: initials of the main words ("Mechanical Engineering" → "ME"), acronyms
 * kept whole ("Data Science & AI" → "DSAI"), single words kept short ("B.Tech" → "BTECH",
 * "2026-27" → "2026-27"). Adds 2, 3… when the code is already taken.
 */
export function suggestCode(name: string, taken: Iterable<string> = []): string {
  const raw = name.trim();
  if (!raw) return "";
  const words = raw.split(/[\s/]+/).filter(Boolean);
  let code: string;
  if (words.length === 1) {
    code = raw.replace(/[^A-Za-z0-9-]/g, "").toUpperCase().slice(0, 10);
  } else {
    code = words
      .filter((w) => !STOP.has(w.toLowerCase()))
      .map((w) => {
        const clean = w.replace(/[^A-Za-z0-9]/g, "");
        if (!clean) return "";
        // Acronyms (AI, ML, IT) and numbers stay whole.
        if (/^[A-Z0-9]{2,}$/.test(clean)) return clean;
        return clean[0].toUpperCase();
      })
      .join("")
      .slice(0, 10);
    if (!code) code = raw.replace(/[^A-Za-z0-9]/g, "").toUpperCase().slice(0, 10);
  }
  const used = new Set(Array.from(taken, (c) => c.toUpperCase()));
  if (!code || !used.has(code)) return code;
  for (let i = 2; i < 100; i++) if (!used.has(`${code}${i}`)) return `${code}${i}`;
  return code;
}

// ---------- CSV ----------

/** RFC 4180-style parser: quoted fields with commas, "" escapes, newlines, CRLF/CR line ends and a leading BOM. Blank lines are dropped. */
export function parseCsv(text: string): string[][] {
  const src = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  let i = 0;
  const endRow = () => {
    row.push(field);
    field = "";
    if (row.some((c) => c.trim() !== "")) rows.push(row);
    row = [];
  };
  while (i < src.length) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i += 2;
          continue;
        }
        quoted = false;
        i++;
        continue;
      }
      field += ch;
      i++;
      continue;
    }
    if (ch === '"' && field.trim() === "") {
      quoted = true;
      field = "";
      i++;
    } else if (ch === ",") {
      row.push(field);
      field = "";
      i++;
    } else if (ch === "\r") {
      endRow();
      i += src[i + 1] === "\n" ? 2 : 1;
    } else if (ch === "\n") {
      endRow();
      i++;
    } else {
      field += ch;
      i++;
    }
  }
  if (field !== "" || row.length) endRow();
  return rows;
}

/** Header row + data rows, cells trimmed. */
export function parseCsvTable(text: string): { headers: string[]; rows: string[][] } {
  const all = parseCsv(text).map((r) => r.map((c) => c.trim()));
  const [headers = [], ...rows] = all;
  return { headers, rows };
}

/** Cells starting with = + - @ (or tab/CR) are prefixed with ' so spreadsheets don't run them as formulas. */
export function escapeCsvCell(value: unknown): string {
  let s = value === null || value === undefined ? "" : String(value);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Excel-safe CSV: UTF-8 BOM, CRLF line ends, escaped cells. */
export function toCsv(rows: unknown[][]): string {
  return "﻿" + rows.map((r) => r.map(escapeCsvCell).join(",")).join("\r\n") + "\r\n";
}

export type ColumnMap = { name: number; code: number; parent: number };

/** Guess which CSV column holds the name, code and parent. -1 = not imported. */
export function autoMapColumns(headers: string[], level: AcademicLevel): ColumnMap {
  const norm = headers.map((h) => h.toLowerCase().replace(/[^a-z]/g, ""));
  const meta = LEVELS[level];
  const parentMeta = meta.parent ? LEVELS[meta.parent] : null;
  const find = (cands: string[]) => {
    for (const c of cands) {
      const i = norm.indexOf(c);
      if (i >= 0) return i;
    }
    return -1;
  };
  const name = find(["name", "title", meta.singular.replace(/[^a-z]/g, ""), meta.plural.replace(/[^a-z]/g, "")]);
  const code = find(["code", "shortcode", "short", "abbreviation", "abbr"]);
  const parent = parentMeta ? find(["parent", parentMeta.singular.replace(/[^a-z]/g, ""), `${parentMeta.singular.replace(/[^a-z]/g, "")}name`, `${parentMeta.singular.replace(/[^a-z]/g, "")}code`]) : -1;
  return { name: name >= 0 ? name : headers.length ? 0 : -1, code, parent: parent === name ? -1 : parent };
}

/** Rows to send to the import endpoint (rows with no name are kept so the server reports them). */
export function buildImportRows(rows: string[][], map: ColumnMap): { name: string; code?: string; parent?: string }[] {
  return rows.map((r) => {
    const out: { name: string; code?: string; parent?: string } = { name: map.name >= 0 ? (r[map.name] ?? "").trim() : "" };
    const code = map.code >= 0 ? (r[map.code] ?? "").trim() : "";
    const parent = map.parent >= 0 ? (r[map.parent] ?? "").trim() : "";
    if (code) out.code = code;
    if (parent) out.parent = parent;
    return out;
  });
}

export const MAX_IMPORT_ROWS = 1000;

// ---------- client-side filtering ----------

export const NO_PARENT = "__none__";
export type ItemFilters = { q: string; parentId: string; status: "active" | "archived" | "all" };

export function filterItems(items: AcademicItem[], level: AcademicLevel, f: ItemFilters): AcademicItem[] {
  const q = f.q.trim().toLowerCase();
  return items
    .filter((it) => it.level === level)
    .filter((it) => f.status === "all" || it.status === f.status)
    .filter((it) => !f.parentId || (f.parentId === NO_PARENT ? !it.parentId : it.parentId === f.parentId))
    .filter((it) => !q || it.name.toLowerCase().includes(q) || it.code.toLowerCase().includes(q))
    .sort((a, b) => a.order - b.order || a.name.localeCompare(b.name));
}

/** True when the item can be deleted (nothing uses it and nothing sits under it). */
export function canDelete(it: AcademicItem, items: AcademicItem[] = []): boolean {
  const kids = Math.max(it.children, items.filter((x) => x.parentId === it.id).length);
  return it.usage.students === 0 && it.usage.batches === 0 && kids === 0;
}

export const inUse = (it: AcademicItem) => it.usage.students > 0 || it.usage.batches > 0;

// ---------- dates ----------

const DATE_FMT = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" });
export const shortDate = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "—" : DATE_FMT.format(d);
};

/** "just now", "5 min ago", "3 h ago", "yesterday", "4 days ago", then a date. */
export function relativeTime(iso: string, now = new Date()): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  const s = Math.max(0, (now.getTime() - d.getTime()) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  const days = Math.floor(s / 86400);
  if (days === 1) return "yesterday";
  if (days < 7) return `${days} days ago`;
  return shortDate(iso);
}

// ---------- batch form: linked lists ----------

export type BatchAcademicSelection = { degree: string; department: string; specialisation: string; section: string; academicYear: string };
export type PickOption = { value: string; label: string };
export type BatchAcademicOptions = Record<keyof BatchAcademicSelection, PickOption[]>;

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

function toOptions(list: AcademicItem[], current: string): PickOption[] {
  const seen = new Set<string>();
  const out: PickOption[] = [];
  for (const it of [...list].sort((a, b) => a.order - b.order || a.name.localeCompare(b.name))) {
    const k = it.name.trim().toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k);
    // Keep the batch's stored spelling as the value so the select shows it ("b.tech" matches "B.Tech").
    out.push({ value: current.trim() && same(it.name, current) ? current : it.name, label: it.name });
  }
  if (current.trim() && !seen.has(current.trim().toLowerCase())) out.unshift({ value: current, label: `${current} (not in list)` });
  return out;
}

/**
 * Options for the batch form's academic selects, from active items. Picking a degree narrows
 * departments to that degree; a department (or else the degree's departments) narrows
 * specialisations, and sections to those departments. Items with no parent (older plain lists) are always offered. The batch's current value is always offered
 * (marked "(not in list)" when it isn't one of the options).
 */
export function batchAcademicOptions(items: AcademicItem[], sel: BatchAcademicSelection): BatchAcademicOptions {
  const active = items.filter((i) => i.status === "active");
  const of = (level: AcademicLevel) => active.filter((i) => i.level === level);
  const degreeIds = sel.degree ? new Set(of("degrees").filter((d) => same(d.name, sel.degree)).map((d) => d.id)) : null;
  // Items without a parent (e.g. copied from the old plain lists) are open to every degree/department.
  const departments = of("departments").filter((d) => !degreeIds || d.parentId === null || degreeIds.has(d.parentId));
  const deptIds = sel.department ? new Set(departments.filter((d) => same(d.name, sel.department)).map((d) => d.id)) : null;
  // No department yet but a degree: scope to that degree's departments.
  const scope = deptIds ?? (degreeIds ? new Set(departments.map((d) => d.id)) : null);
  const specialisations = of("specialisations").filter((s) => !scope || s.parentId === null || scope.has(s.parentId));
  const sections = of("sections").filter((s) => !scope || s.parentId === null || scope.has(s.parentId));
  return {
    degree: toOptions(of("degrees"), sel.degree),
    department: toOptions(departments, sel.department),
    specialisation: toOptions(specialisations, sel.specialisation),
    section: toOptions(sections, sel.section),
    academicYear: toOptions(of("academicYears"), sel.academicYear),
  };
}

/** After a change upstream, clear downstream values that no longer fit (values never in the list are left alone). */
export function pruneAcademicSelection(items: AcademicItem[], sel: BatchAcademicSelection): BatchAcademicSelection {
  const active = items.filter((i) => i.status === "active");
  const known = (level: AcademicLevel, v: string) => active.some((i) => i.level === level && same(i.name, v));
  const next = { ...sel };
  const fits = (key: "department" | "specialisation" | "section", level: AcademicLevel) => {
    if (!next[key] || !known(level, next[key])) return;
    const opts = batchAcademicOptions(items, next)[key];
    if (!opts.some((o) => same(o.value, next[key]) && !o.label.endsWith("(not in list)"))) next[key] = "";
  };
  fits("department", "departments");
  fits("specialisation", "specialisations");
  fits("section", "sections");
  return next;
}
