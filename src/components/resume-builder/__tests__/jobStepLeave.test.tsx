// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { button, cleanup, click, flush, render } from "@/test-utils/render";
import { ResumeBuilderJobDescriptionStep } from "../ResumeBuilderJobDescriptionStep";

vi.mock("@/components/chrome-extension/AddToChromeButton", () => ({ AddToChromeButton: () => null }));
afterEach(() => cleanup());

function start() {
  let read!: (r: null) => void;
  const onContinueWithJd = vi.fn();
  const ui = render(
    <ResumeBuilderJobDescriptionStep
      value={"Backend engineer who knows Kafka and Postgres. ".repeat(3)}
      onChange={() => undefined}
      jdSummary={null}
      analyzing={false}
      onAnalyze={() => new Promise((r) => (read = r))}
      onContinueWithJd={onContinueWithJd}
      onSkip={() => undefined}
      onBack={() => undefined}
    />,
  );
  click(button("Tailor and build"));
  return { ui, onContinueWithJd, finishReading: () => read(null) };
}

describe("Tailor and build", () => {
  it("left (Skip or Back) while the job was read: nothing more is built", async () => {
    const { ui, onContinueWithJd, finishReading } = start();
    ui.unmount();
    finishReading();
    await flush();
    expect(onContinueWithJd).not.toHaveBeenCalled();
  });

  it("still there: the build starts", async () => {
    const { onContinueWithJd, finishReading } = start();
    finishReading();
    await flush();
    expect(onContinueWithJd).toHaveBeenCalledTimes(1);
  });
});
