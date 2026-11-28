// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, click, render, text } from "@/test-utils/render";
import { DataTable, type Column } from "../DataTable";
import { TextField } from "../form";
import { StatusBadge, statusLabel } from "../StatusBadge";
import { filtersToQuery } from "../filters";

afterEach(cleanup);

type Row = { id: string; name: string; score: number };
const rows: Row[] = [
  { id: "1", name: "Asha", score: 72 },
  { id: "2", name: "Ravi", score: 91 },
  { id: "3", name: "Meera", score: 55 },
];
const columns: Column<Row>[] = [
  { key: "name", header: "Student", sortValue: (r) => r.name },
  { key: "score", header: "Score", align: "right", sortValue: (r) => r.score, cell: (r) => `${r.score}` },
];

describe("DataTable", () => {
  it("renders a table for desktop and stacked cards for phones from the same rows", () => {
    const { container } = render(<DataTable rows={rows} columns={columns} rowKey={(r) => r.id} caption="Students" />);
    expect(container.querySelectorAll("table tbody tr")).toHaveLength(3);
    // phone list: one card per row, each with label/value pairs (title = first column)
    const cards = container.querySelectorAll("ul > li");
    expect(cards).toHaveLength(3);
    expect(cards[0].textContent).toContain("Asha");
    expect(cards[0].querySelector("dt")?.textContent).toBe("Score");
  });

  it("sorts by a column when its header is clicked (asc, then desc)", () => {
    const { container } = render(<DataTable rows={rows} columns={columns} rowKey={(r) => r.id} />);
    const header = Array.from(container.querySelectorAll("th button")).find((b) => b.textContent?.includes("Score")) as HTMLElement;
    click(header);
    const first = () => container.querySelector("table tbody tr td")?.textContent;
    expect(first()).toBe("Meera");
    click(header);
    expect(first()).toBe("Ravi");
  });

  it("shows loading, error with retry, and empty states", () => {
    const onRetry = vi.fn();
    const a = render(<DataTable rows={[]} columns={columns} rowKey={(r) => r.id} loading />);
    expect(a.container.querySelector('[aria-busy="true"]')).not.toBeNull();
    cleanup();
    render(<DataTable rows={[]} columns={columns} rowKey={(r) => r.id} error="Network down" onRetry={onRetry} />);
    expect(text()).toContain("Network down");
    click(document.querySelector("button") as HTMLElement);
    expect(onRetry).toHaveBeenCalled();
    cleanup();
    render(<DataTable rows={[]} columns={columns} rowKey={(r) => r.id} empty={<p>No students yet</p>} />);
    expect(text()).toContain("No students yet");
  });

  it("selects all rows on the page for bulk actions", () => {
    const onSelected = vi.fn();
    const { container } = render(
      <DataTable rows={rows} columns={columns} rowKey={(r) => r.id} selectable selected={new Set()} onSelectedChange={onSelected} />,
    );
    const all = container.querySelector('input[aria-label="Select all on this page"]') as HTMLInputElement;
    click(all);
    expect([...(onSelected.mock.calls[0][0] as Set<string>)]).toEqual(["1", "2", "3"]);
  });

  it("pages client-side", () => {
    const many = Array.from({ length: 25 }, (_, i) => ({ id: String(i), name: `S${i}`, score: i }));
    const { container } = render(<DataTable rows={many} columns={columns} rowKey={(r) => r.id} pageSize={10} />);
    expect(container.querySelectorAll("table tbody tr")).toHaveLength(10);
    expect(text()).toContain("1–10 of 25");
  });
});

describe("TextField", () => {
  it("links the label, marks required, and points the control at its error", () => {
    const { container } = render(<TextField label="Batch name" required value="" onChange={() => {}} error="Enter a batch name" />);
    const input = container.querySelector("input")!;
    const label = container.querySelector("label")!;
    expect(label.getAttribute("for")).toBe(input.id);
    expect(input.getAttribute("aria-invalid")).toBe("true");
    const err = document.getElementById(input.getAttribute("aria-describedby")!);
    expect(err?.textContent).toBe("Enter a batch name");
    expect(text()).toContain("(required)");
  });
});

describe("StatusBadge", () => {
  it("always shows the status as text", () => {
    render(<StatusBadge status="in_progress" />);
    expect(text()).toBe("In progress");
    expect(statusLabel("missed")).toBe("Missed");
  });
});

describe("filtersToQuery", () => {
  it("sends the range, custom dates only for custom, and multi filters as lists", () => {
    expect(filtersToQuery({ range: "30d", from: "2026-01-01", multi: { batch: ["a", "b"], type: [] } }, "Asia/Kolkata")).toEqual({
      range: "30d",
      batch: "a,b",
      tz: "Asia/Kolkata",
    });
    expect(filtersToQuery({ range: "custom", from: "2026-01-01", to: "2026-01-31", multi: {} })).toEqual({ range: "custom", from: "2026-01-01", to: "2026-01-31" });
  });
});
