// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { nextFrames } from "../next-frames";

describe("nextFrames", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("a tab in the background draws no frames: it goes on anyway (a download waited forever)", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("requestAnimationFrame", () => 0);
    const done = vi.fn();
    void nextFrames().then(done);
    await vi.advanceTimersByTimeAsync(250);
    expect(done).toHaveBeenCalled();
  });
});
