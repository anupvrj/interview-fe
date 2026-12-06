// @vitest-environment jsdom
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, button, cleanup, click, flush, render } from "@/test-utils/render";
import { ConfirmDialog } from "../ConfirmDialog";
import { PageTabPanel, PageTabs } from "../PageTabs";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { focusFirstInvalid } from "@/lib/a11y/focusFirstInvalid";
import { formatDocumentTitle, useDocumentTitle, TITLE_PRIORITY } from "@/lib/a11y/useDocumentTitle";
import { scoreSummary } from "../student-profile/ScoreTrend";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(""),
  usePathname: () => "/x",
}));
vi.mock("next/font/google", () => {
  const font = () => ({ className: "", variable: "", style: {} });
  return { Geist: font, Geist_Mono: font, Caveat: font };
});

afterEach(() => cleanup());

function keydown(el: Element, key: string) {
  act(() => {
    el.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
  });
}

function ConfirmHost() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Archive batch
      </button>
      <ConfirmDialog open={open} onOpenChange={setOpen} title="Archive?" description="It can be restored." onConfirm={() => undefined} />
    </>
  );
}

function SheetHost() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        New batch
      </button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent>
          <SheetTitle>New batch</SheetTitle>
          <SheetDescription>Details</SheetDescription>
          <button type="button" onClick={() => setOpen(false)}>
            Done
          </button>
        </SheetContent>
      </Sheet>
    </>
  );
}

describe("focus return for controlled dialogs (WCAG 2.4.3)", () => {
  it("ConfirmDialog returns focus to the button that opened it", async () => {
    render(<ConfirmHost />);
    const opener = button("Archive batch");
    opener.focus();
    click(opener);
    await flush();
    expect(document.querySelector('[role="alertdialog"]')).not.toBeNull();
    expect(document.activeElement).not.toBe(opener);
    const cancel = Array.from(document.querySelectorAll<HTMLElement>('[role="alertdialog"] button')).find((b) => b.textContent?.trim() === "Cancel")!;
    click(cancel);
    await flush();
    expect(document.querySelector('[role="alertdialog"]')).toBeNull();
    expect(document.activeElement).toBe(opener);
  });

  it("Sheet returns focus to its opener when closed from inside", async () => {
    render(<SheetHost />);
    const opener = button("New batch");
    opener.focus();
    click(opener);
    await flush();
    expect(document.querySelector('[role="dialog"]')).not.toBeNull();
    click(button("Done"));
    await flush();
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(document.activeElement).toBe(opener);
  });
});

function TabsHost() {
  const [tab, setTab] = useState<"a" | "b" | "c">("a");
  return (
    <>
      <PageTabs
        label="Sections"
        idBase="t"
        value={tab}
        onChange={setTab}
        tabs={[
          { key: "a", label: "Alpha", count: 3 },
          { key: "b", label: "Beta" },
          { key: "c", label: "Gamma" },
        ]}
      />
      <PageTabPanel idBase="t" tabKey={tab}>
        Panel {tab}
      </PageTabPanel>
    </>
  );
}

describe("PageTabs keyboard (WAI-ARIA tabs)", () => {
  it("uses one tab stop, arrows/Home/End move and select, and the panel is labelled by its tab", () => {
    render(<TabsHost />);
    const tabs = () => Array.from(document.querySelectorAll<HTMLElement>('[role="tab"]'));
    expect(tabs().map((t) => t.tabIndex)).toEqual([0, -1, -1]);
    expect(tabs()[0].getAttribute("aria-controls")).toBe("t-panel-a");
    const panel = () => document.querySelector('[role="tabpanel"]')!;
    expect(panel().getAttribute("aria-labelledby")).toBe("t-tab-a");

    tabs()[0].focus();
    keydown(tabs()[0], "ArrowRight");
    expect(tabs()[1].getAttribute("aria-selected")).toBe("true");
    expect(document.activeElement).toBe(tabs()[1]);
    expect(tabs().map((t) => t.tabIndex)).toEqual([-1, 0, -1]);
    expect(panel().id).toBe("t-panel-b");

    keydown(tabs()[1], "End");
    expect(document.activeElement).toBe(tabs()[2]);
    keydown(tabs()[2], "ArrowRight");
    expect(document.activeElement).toBe(tabs()[0]);
    keydown(tabs()[0], "ArrowLeft");
    expect(document.activeElement).toBe(tabs()[2]);
    keydown(tabs()[2], "Home");
    expect(tabs()[0].getAttribute("aria-selected")).toBe("true");
  });

  it("shows the selected tab's count at full contrast (no white/80)", () => {
    render(<TabsHost />);
    const count = document.querySelector('[role="tab"][aria-selected="true"] span')!;
    expect(count.className).toContain("text-primary-foreground");
    expect(count.className).not.toMatch(/\/80/);
  });
});

describe("focusFirstInvalid", () => {
  it("focuses the first invalid control, and the first enabled radio of an invalid radiogroup", () => {
    const root = document.createElement("div");
    root.innerHTML = `<div role="radiogroup" aria-invalid="true"><input type="radio" disabled /><input id="r2" type="radio" /></div><input id="t" aria-invalid="true" />`;
    document.body.appendChild(root);
    expect(focusFirstInvalid(root)?.id).toBe("r2");
    expect(document.activeElement?.id).toBe("r2");
  });
});

function Titled({ title, priority }: { title: string | null; priority?: number }) {
  useDocumentTitle(title, priority);
  return null;
}

describe("useDocumentTitle (WCAG 2.4.2)", () => {
  it("uses the site template, lets a page title beat the layout fallback, and restores on unmount", () => {
    document.title = "Default";
    const layout = render(<Titled title="Batches" priority={TITLE_PRIORITY.layout} />);
    expect(document.title).toBe(formatDocumentTitle("Batches"));
    expect(document.title).toBe("Batches | Interview Trix");
    const page = render(<Titled title="CSE 2026 – A" />);
    expect(document.title).toBe("CSE 2026 – A | Interview Trix");
    // A layout re-render after the page must not take the title back.
    layout.rerender(<Titled title="Batches" priority={TITLE_PRIORITY.layout} />);
    expect(document.title).toBe("CSE 2026 – A | Interview Trix");
    page.unmount();
    expect(document.title).toBe("Batches | Interview Trix");
  });
});

describe("chart text alternatives", () => {
  it("summarises a score trend", () => {
    expect(scoreSummary([{ full: "3 Jan 2027", score: 62 }, { full: "9 Jan 2027", score: 55 }, { full: "20 Feb 2027", score: 78 }])).toBe(
      "Line chart of 3 interview scores out of 100, from 3 Jan 2027 to 20 Feb 2027: 62 to 78, lowest 55, highest 78.",
    );
  });
});
