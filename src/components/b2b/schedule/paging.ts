/** The largest page the institute list endpoints return. */
export const MAX_PAGE_SIZE = 100;

/** Reads every page of a paged list, in order, until `total` items are in hand (or a page comes back empty). */
export async function fetchAllPages<T>(fetchPage: (page: number, pageSize: number) => Promise<{ items: T[]; total: number }>): Promise<T[]> {
  const all: T[] = [];
  for (let page = 1; ; page += 1) {
    const { items, total } = await fetchPage(page, MAX_PAGE_SIZE);
    all.push(...items);
    if (!items.length || all.length >= total) return all;
  }
}
