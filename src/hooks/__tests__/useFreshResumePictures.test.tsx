// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render } from "@/test-utils/render";
import type { Resume } from "@/lib/api";
import { PICTURE_CHECK_MS, PICTURE_CHECKS, useFreshResumePictures } from "../useFreshResumePictures";

const resume = (thumbnailStale: boolean) => ({ resumeId: "r", thumbnailStale }) as Resume;
const refetch = vi.fn();
function List({ resumes, fetching = false }: { resumes: Resume[]; fetching?: boolean }) {
  useFreshResumePictures(resumes, fetching, refetch);
  return null;
}
const pass = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));

beforeEach(() => {
  vi.useFakeTimers();
  refetch.mockReset();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("useFreshResumePictures", () => {
  it("looks again while the picture of a resume just edited is being made", async () => {
    render(<List resumes={[resume(true), resume(false)]} />);
    await pass(PICTURE_CHECK_MS);
    expect(refetch).toHaveBeenCalledTimes(1);
  });

  it("leaves the list alone when the latest pictures are there", async () => {
    render(<List resumes={[resume(false), resume(false), resume(false), resume(true)]} />);
    await pass(PICTURE_CHECK_MS * 3);
    expect(refetch).not.toHaveBeenCalled();
  });

  it("gives up after a minute", async () => {
    const list = render(<List resumes={[resume(true)]} />);
    for (let i = 0; i < PICTURE_CHECKS + 5; i += 1) {
      await pass(PICTURE_CHECK_MS);
      list.rerender(<List resumes={[resume(true)]} fetching />);
      list.rerender(<List resumes={[resume(true)]} />);
    }
    expect(refetch).toHaveBeenCalledTimes(PICTURE_CHECKS);
  });
});
