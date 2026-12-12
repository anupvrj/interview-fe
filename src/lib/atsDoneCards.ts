/**
 * Cards taken off the ATS list in this tab, kept through a refresh until the next full check.
 * `aside`: those only set aside (Done / Not relevant), which "Show them" brings back.
 */
export type DoneCards = { done: string[]; aside: string[] };

const strings = (value: unknown): string[] => (Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : []);

export function readDoneCards(key: string | null): DoneCards {
  try {
    const saved: unknown = key ? JSON.parse(window.sessionStorage.getItem(key) || "null") : null;
    // Saved before the two were told apart: let "Show them" bring any of them back.
    if (Array.isArray(saved)) return { done: strings(saved), aside: strings(saved) };
    const { done, aside } = (saved ?? {}) as Partial<DoneCards>;
    return { done: strings(done), aside: strings(aside) };
  } catch {
    return { done: [], aside: [] }; // private mode
  }
}

export function saveDoneCards(key: string, done: Iterable<string>, aside: Iterable<string>): void {
  try {
    window.sessionStorage.setItem(key, JSON.stringify({ done: [...done], aside: [...aside] } satisfies DoneCards));
  } catch {
    /* private mode */
  }
}
