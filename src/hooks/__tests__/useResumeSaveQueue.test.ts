import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ResumeSaveQueue, type SaveStatus } from "../useResumeSaveQueue";

/** A fake editor: `text` is what's on screen; each request waits until the test settles it. */
function setup() {
  const editor = { text: "a", ready: true };
  const requests: Array<{ text: string; extras?: Record<string, unknown>; ok: () => void; fail: (e?: unknown) => void }> = [];
  let open = 0;
  let mostOpen = 0;
  const statuses: SaveStatus[] = [];
  const queue = new ResumeSaveQueue<{ text: string }>({
    read: () => (editor.ready ? { text: editor.text } : null),
    same: (a, b) => a.text === b.text,
    isConflict: (e) => e === "conflict",
    onStatus: (s) => statuses.push(s),
    send: (snapshot, extras) => {
      open += 1;
      mostOpen = Math.max(mostOpen, open);
      return new Promise<void>((resolve, reject) => {
        requests.push({
          text: snapshot.text,
          extras,
          ok: () => {
            open -= 1;
            resolve();
          },
          fail: (e = new Error("offline")) => {
            open -= 1;
            reject(e);
          },
        });
      });
    },
  });
  const type = (text: string) => {
    editor.text = text;
    queue.markDirty();
  };
  const tick = (ms = 0) => vi.advanceTimersByTimeAsync(ms);
  return { editor, queue, requests, statuses, type, tick, mostOpen: () => mostOpen, status: () => statuses[statuses.length - 1] };
}

describe("ResumeSaveQueue", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("saves the newest edits shortly after the first one", async () => {
    const { type, tick, requests, status } = setup();
    type("ab");
    await tick(1000);
    type("abc");
    expect(requests).toHaveLength(0);
    await tick(500);
    expect(requests.map((r) => r.text)).toEqual(["abc"]);
    requests[0].ok();
    await tick();
    expect(status()).toEqual({ dirty: false, saving: false, failed: false });
    await tick(60_000);
    expect(requests).toHaveLength(1);
  });

  it("never has two requests out at once, and saves what changed during one after it", async () => {
    const { type, tick, requests, queue, mostOpen, status } = setup();
    type("ab");
    await tick(1500);
    type("abc");
    queue.flush();
    const saved = queue.saveNow();
    await tick(10_000);
    expect(requests.map((r) => r.text)).toEqual(["ab"]);
    requests[0].ok();
    await tick();
    expect(requests.map((r) => r.text)).toEqual(["ab", "abc"]);
    requests[1].ok();
    await saved;
    await tick(60_000);
    expect(requests).toHaveLength(2);
    expect(mostOpen()).toBe(1);
    expect(status().dirty).toBe(false);
  });

  it("notices a change during a save even when nobody reported it", async () => {
    const { type, tick, requests, editor } = setup();
    type("ab");
    await tick(1500);
    editor.text = "abc";
    requests[0].ok();
    await tick(1500);
    expect(requests.map((r) => r.text)).toEqual(["ab", "abc"]);
  });

  it("keeps trying after a failure, waiting longer each time", async () => {
    const { type, tick, requests, status } = setup();
    type("ab");
    await tick(1500);
    for (const wait of [2000, 5000, 15_000, 30_000, 30_000]) {
      const sent = requests.length;
      requests[sent - 1].fail();
      await tick(wait - 1);
      expect(requests).toHaveLength(sent);
      expect(status()).toEqual({ dirty: true, saving: false, failed: true });
      await tick(1);
      expect(requests).toHaveLength(sent + 1);
    }
    requests[requests.length - 1].ok();
    await tick();
    expect(status()).toEqual({ dirty: false, saving: false, failed: false });
  });

  it("after a failure, the next edit or coming back online tries sooner", async () => {
    const { type, tick, requests, queue } = setup();
    type("ab");
    await tick(1500);
    requests[0].fail();
    await tick();
    requests.length = 0;
    queue.retryNow();
    await tick();
    expect(requests).toHaveLength(1);
    requests[0].fail(); // next try: 5 s
    await tick();
    type("abc");
    await tick(1500);
    expect(requests.map((r) => r.text)).toEqual(["ab", "abc"]);
  });

  it("saveNow rejects when it can't save, and the edits stay unsaved", async () => {
    const { type, tick, requests, queue } = setup();
    type("ab");
    const saved = queue.saveNow();
    const outcome = expect(saved).rejects.toThrow("offline");
    await tick();
    requests[0].fail();
    await outcome;
    expect(queue.isDirty).toBe(true);
  });

  it("saveNow has nothing to do when everything is saved, unless the caller adds something", async () => {
    const { queue, requests, tick } = setup();
    await queue.saveNow();
    expect(requests).toHaveLength(0);
    const saved = queue.saveNow({ pdfS3Key: "" });
    await tick();
    expect(requests.map((r) => r.extras)).toEqual([{ pdfS3Key: "" }]);
    requests[0].ok();
    await saved;
  });

  it("stops at a real conflict until the user has chosen", async () => {
    const { type, tick, requests, queue, status } = setup();
    type("ab");
    await tick(1500);
    requests[0].fail("conflict");
    await tick();
    type("abc");
    queue.flush();
    await expect(queue.saveNow()).rejects.toBe("conflict");
    await tick(120_000);
    expect(requests).toHaveLength(1);
    expect(status()).toEqual({ dirty: true, saving: false, failed: false });
    queue.resume();
    void queue.saveNow();
    await tick();
    expect(requests.map((r) => r.text)).toEqual(["ab", "abc"]);
  });

  it("sends nothing while an AI rewrite writes the resume, then catches up", async () => {
    const { type, tick, requests, queue } = setup();
    let done: () => void = () => undefined;
    const work = queue.runExclusive(() => new Promise<void>((r) => (done = r)));
    await tick();
    type("ab");
    await tick(20_000);
    expect(requests).toHaveLength(0);
    done();
    await work;
    await tick(1500);
    expect(requests.map((r) => r.text)).toEqual(["ab"]);
  });

  it("an AI rewrite waits for the save under way", async () => {
    const { type, tick, requests, queue } = setup();
    type("ab");
    await tick(1500);
    const work = vi.fn(async () => undefined);
    const ran = queue.runExclusive(work);
    await tick();
    expect(work).not.toHaveBeenCalled();
    requests[0].ok();
    await ran;
    expect(work).toHaveBeenCalledTimes(1);
  });

  it("leaving sends the text as it was then, after the save under way", async () => {
    const { type, tick, requests, queue, editor } = setup();
    type("ab");
    await tick(1500);
    type("abc");
    queue.leave();
    editor.text = "another resume";
    requests[0].ok();
    await tick();
    expect(requests.map((r) => r.text)).toEqual(["ab", "abc"]);
    requests[1].fail();
    await tick(120_000);
    expect(requests).toHaveLength(2); // no retries once the editor is gone
  });

  it("markSaved drops what was waiting", async () => {
    const { type, tick, requests, queue } = setup();
    type("ab");
    queue.markSaved();
    await tick(60_000);
    expect(requests).toHaveLength(0);
  });

  it("waits while the editor is still loading", async () => {
    const { type, tick, requests, editor } = setup();
    editor.ready = false;
    type("ab");
    await tick(5000);
    expect(requests).toHaveLength(0);
    editor.ready = true;
    await tick(500);
    expect(requests.map((r) => r.text)).toEqual(["ab"]);
  });
});
