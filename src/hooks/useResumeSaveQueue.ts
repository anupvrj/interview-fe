import { useEffect, useLayoutEffect, useRef, useState } from "react";

/** How long after the first unsaved edit a save goes out (later edits ride along). */
export const SAVE_DELAY_MS = 1500;
/** Waits between tries after a failed save; the last one repeats. */
export const RETRY_DELAYS_MS = [2000, 5000, 15000, 30000];

export interface SaveStatus {
  /** There are edits the server doesn't have yet. */
  dirty: boolean;
  saving: boolean;
  /** The last try failed; another one is coming. */
  failed: boolean;
}

export interface SaveQueueConfig<S> {
  /** What would be saved right now; null while the editor isn't ready. */
  read: () => S | null;
  /** Would both send the same thing? */
  same: (a: S, b: S) => boolean;
  send: (snapshot: S, extras?: Record<string, unknown>) => Promise<unknown>;
  /** Another tab saved first: stop until the user picks a version. */
  isConflict: (error: unknown) => boolean;
  onStatus?: (status: SaveStatus) => void;
  /** A save reached the server. */
  onSaved?: () => void;
}

const ignore = () => undefined;

/**
 * The one way the resume editor saves. One request at a time (two at once made the server
 * refuse the second as "changed in another tab"), always the newest edits, and a failed save
 * is tried again until it works.
 */
export class ResumeSaveQueue<S> {
  private status: SaveStatus = { dirty: false, saving: false, failed: false };
  private inFlight: Promise<void> | null = null;
  private hold: Promise<void> | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private dueAt = 0;
  private failures = 0;
  /** Goes up with every edit: one that lands during a save needs another save. */
  private edits = 0;
  private conflict: unknown = null;
  private active = true;

  constructor(private readonly config: SaveQueueConfig<S>) {}

  get isDirty(): boolean {
    return this.status.dirty;
  }

  /** Something changed: save it soon. */
  markDirty(delay = SAVE_DELAY_MS): void {
    this.edits += 1;
    this.set({ dirty: true });
    this.schedule(delay);
  }

  /** The server already has what's on screen (just loaded, imported or restored). */
  markSaved(): void {
    this.failures = 0;
    this.clearTimer();
    this.set({ dirty: false, failed: false });
  }

  /**
   * Resolves once everything up to now is on the server; rejects if it can't be saved.
   * `extras` go along in the request (and send one even with nothing unsaved).
   */
  async saveNow(extras?: Record<string, unknown>): Promise<void> {
    while (this.busy) await this.busy;
    if (this.conflict) throw this.conflict;
    if (!this.status.dirty && !extras) return;
    await this.start(extras);
  }

  /** Leaving or going to the background: send what's unsaved, without waiting for it. */
  flush(): void {
    if (this.status.dirty && !this.conflict) void this.saveNow().catch(ignore);
  }

  /**
   * Run something that itself changes the resume on the server (an AI rewrite): no save goes
   * out at the same time. Don't call saveNow inside.
   */
  async runExclusive<T>(work: () => Promise<T>): Promise<T> {
    while (this.busy) await this.busy;
    let release: () => void = ignore;
    this.hold = new Promise<void>((resolve) => {
      release = resolve;
    });
    this.clearTimer();
    try {
      return await work();
    } finally {
      this.hold = null;
      release();
      if (this.status.dirty) this.schedule(SAVE_DELAY_MS);
    }
  }

  /** Try again at once (back online). */
  retryNow(): void {
    if (this.status.dirty) this.schedule(0);
  }

  /** Changed in another tab: hold every save until the user chooses. */
  pause(reason: unknown): void {
    this.conflict = reason;
    this.clearTimer();
  }

  resume(): void {
    this.conflict = null;
  }

  activate(): void {
    this.active = true;
    if (this.status.dirty) this.schedule(SAVE_DELAY_MS);
  }

  /** The editor is closing: one last save of what's there now, after the one under way. */
  leave(): void {
    this.active = false;
    this.clearTimer();
    if (!this.status.dirty || this.conflict) return;
    // Read now: the fields and the resume are gone by the time a save under way finishes.
    const snapshot = this.config.read();
    if (!snapshot) return;
    void (async () => {
      while (this.busy) await this.busy;
      if (this.status.dirty && !this.conflict) await this.start(undefined, snapshot);
    })().catch(ignore);
  }

  /** The request (or AI rewrite) under way; callers loop on it, as another may start first. */
  private get busy(): Promise<void> | null {
    return this.inFlight?.catch(ignore) ?? this.hold;
  }

  private start(extras?: Record<string, unknown>, snapshot: S | null = this.config.read()): Promise<void> {
    this.clearTimer();
    if (!snapshot) return Promise.reject(new Error("Resume layout not ready"));
    const edits = this.edits;
    this.set({ saving: true });
    const run = Promise.resolve()
      .then(() => this.config.send(snapshot, extras))
      .then(
        () => {
          this.inFlight = null;
          this.failures = 0;
          const now = this.config.read();
          const dirty = this.edits !== edits || (now !== null && !this.config.same(snapshot, now));
          this.set({ dirty, saving: false, failed: false });
          if (dirty) this.schedule(SAVE_DELAY_MS);
          this.config.onSaved?.();
        },
        (error: unknown) => {
          this.inFlight = null;
          if (this.config.isConflict(error)) {
            this.pause(error);
            this.set({ dirty: true, saving: false, failed: false });
          } else {
            this.set({ dirty: true, saving: false, failed: true });
            this.schedule(RETRY_DELAYS_MS[Math.min(this.failures, RETRY_DELAYS_MS.length - 1)]);
            this.failures += 1;
          }
          throw error;
        },
      );
    this.inFlight = run;
    run.catch(ignore);
    return run;
  }

  private schedule(delay: number): void {
    if (!this.active || this.conflict || this.hold) return;
    const dueAt = Date.now() + delay;
    if (this.timer) {
      if (dueAt >= this.dueAt) return;
      clearTimeout(this.timer);
    }
    this.dueAt = dueAt;
    this.timer = setTimeout(() => {
      this.timer = null;
      // A save under way schedules the next one itself when it ends.
      if (!this.status.dirty || this.inFlight) return;
      if (this.config.read()) void this.start().catch(ignore);
      else this.schedule(500); // still loading
    }, delay);
  }

  private clearTimer(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  private set(next: Partial<SaveStatus>): void {
    const status = { ...this.status, ...next };
    const changed = (Object.keys(status) as (keyof SaveStatus)[]).some((k) => status[k] !== this.status[k]);
    this.status = status;
    if (changed) this.config.onStatus?.(status);
  }
}

/** The editor's save queue and its status. `key`: the resume it saves (a new one ends the old). */
export function useResumeSaveQueue<S>(key: string | undefined, config: Omit<SaveQueueConfig<S>, "onStatus">) {
  const latest = useRef(config);
  latest.current = config;
  const [status, setStatus] = useState<SaveStatus>({ dirty: false, saving: false, failed: false });
  const ref = useRef<ResumeSaveQueue<S> | null>(null);
  if (!ref.current) {
    ref.current = new ResumeSaveQueue<S>({
      read: () => latest.current.read(),
      same: (a, b) => latest.current.same(a, b),
      send: (snapshot, extras) => latest.current.send(snapshot, extras),
      isConflict: (error) => latest.current.isConflict(error),
      onSaved: () => latest.current.onSaved?.(),
      onStatus: setStatus,
    });
  }
  const queue = ref.current;

  // Layout effect: its cleanup runs while the page is still there to read.
  useLayoutEffect(() => {
    queue.activate();
    return () => queue.leave();
  }, [queue, key]);

  useEffect(() => {
    const onOnline = () => queue.retryNow();
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
  }, [queue]);

  return { queue, status };
}
