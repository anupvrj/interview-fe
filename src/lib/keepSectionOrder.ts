interface OrderedSection {
  id: string;
  type: string;
}

/**
 * After an AI rewrite: the person's sections stay in their order, shown or hidden as they were,
 * whatever order the rewrite came back with. A section the rewrite added (a first summary) goes
 * where the rewrite put it.
 */
export function keepSectionOrder<T extends OrderedSection>(own: T[], rewritten: T[] | undefined): T[] {
  const kept = [...own];
  (rewritten ?? []).forEach((section, i) => {
    if (kept.some((s) => s.id === section.id || s.type === section.type)) return;
    const before = rewritten!.slice(0, i).reverse().find((s) => kept.some((k) => k.id === s.id));
    kept.splice(before ? kept.findIndex((k) => k.id === before.id) + 1 : kept.length, 0, section);
  });
  return kept;
}
