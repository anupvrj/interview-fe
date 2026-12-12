import { describe, expect, it } from "vitest";
import type { Resume } from "@/lib/api";
import { fillMissingArrangement } from "../fillMissingArrangement";

type Layout = NonNullable<Resume["layout"]>;
type Order = NonNullable<Resume["sectionOrder"]>;
const section = (id: string, column?: "left" | "right") => ({ id, type: id, title: id, visible: true, ...(column ? { column } : {}) });
const two = {
  layout: { type: "double", columnWidths: { left: 36, right: 64 }, padding: { top: 5, bottom: 5, left: 5, right: 5 } } as Layout,
  sectionOrder: [section("personalInfo"), section("experience", "right"), section("skills", "left")] as Order,
};
const one = {
  layout: { type: "single", columnWidths: { left: 60, right: 40 }, padding: { top: 20, bottom: 20, left: 20, right: 20 } } as Layout,
  sectionOrder: [section("personalInfo"), section("experience"), section("skills")] as Order,
};

describe("fillMissingArrangement", () => {
  it("leaves the user's order, margins and column widths alone", () => {
    const saved = {
      layout: { type: "double", columnWidths: { left: 45, right: 55 }, padding: { top: 12, bottom: 12, left: 9, right: 9 } } as Layout,
      sectionOrder: [section("skills", "right"), section("personalInfo"), section("experience", "left")] as Order,
    };
    expect(fillMissingArrangement(saved, two)).toEqual({ ...saved, changed: false });
    const single = { layout: { ...one.layout, padding: { top: 8, bottom: 8, left: 8, right: 8 } } as Layout, sectionOrder: [...one.sectionOrder].reverse() };
    expect(fillMissingArrangement(single, one)).toEqual({ ...single, changed: false });
  });

  it("gives a section without a column one, in place", () => {
    const saved = { layout: two.layout, sectionOrder: [section("skills", "right"), section("experience"), section("custom_1")] as Order };
    const next = fillMissingArrangement(saved, two);
    expect(next.changed).toBe(true);
    expect(next.sectionOrder?.map((s) => [s.id, s.column])).toEqual([["skills", "right"], ["experience", "right"], ["custom_1", "left"]]);
  });

  it("a resume saved without its design's two columns gets them, in the user's order and margins", () => {
    const saved = {
      layout: { type: "single", columnWidths: { left: 60, right: 40 }, padding: { top: 12, bottom: 12, left: 9, right: 9 }, fontFamily: "Georgia" } as unknown as Layout,
      sectionOrder: [section("skills"), section("personalInfo"), section("experience")] as Order,
    };
    const next = fillMissingArrangement(saved, two);
    expect(next.layout).toEqual({ type: "double", columnWidths: { left: 36, right: 64 }, padding: saved.layout.padding, fontFamily: "Georgia" });
    expect(next.sectionOrder?.map((s) => [s.id, s.column])).toEqual([["skills", "left"], ["personalInfo", undefined], ["experience", "right"]]);
  });

  it("with no layout, or the one every new resume starts with, uses the design's", () => {
    expect(fillMissingArrangement({ layout: undefined, sectionOrder: undefined }, two)).toEqual({ ...two, changed: true });
    const fresh = { type: "single", columnWidths: { left: 60, right: 40 }, padding: { top: 8, bottom: 8, left: 8, right: 8 }, dateFormat: "MM/YYYY" } as unknown as Layout;
    const mercury = { ...one, templateId: "mercury" };
    const { dateFormat: _none, ...brandNew } = fresh as Layout & { dateFormat?: string };
    void _none;
    expect(fillMissingArrangement({ layout: brandNew, sectionOrder: one.sectionOrder }, mercury).layout?.padding).toEqual({ top: 8, bottom: 8, left: 20, right: 20 });
    // Saved by the editor: those margins are the user's.
    const saved = { layout: { ...brandNew, dismissedEmptyTrailingPages: 0 } as Layout, sectionOrder: one.sectionOrder };
    expect(fillMissingArrangement(saved, mercury)).toEqual({ ...saved, changed: false });
    expect(fillMissingArrangement({ layout: fresh, sectionOrder: two.sectionOrder }, two).layout).toEqual({ ...two.layout, dateFormat: "MM/YYYY" });
  });
});
