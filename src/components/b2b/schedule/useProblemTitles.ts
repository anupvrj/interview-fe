"use client";

import { useEffect, useState } from "react";
import { adminApi, systemDesignApi } from "@/lib/api";

type Titles = Record<string, string>;

async function codingTitles(ids: string[]): Promise<Titles> {
  // The catalog searches by id too; keep only exact matches.
  const found = await Promise.all(
    ids.map((id) =>
      adminApi
        .listCodingProblemsCatalog({ search: id, limit: 10 })
        .then((rows) => rows.find((p) => p.problemId === id))
        .catch(() => undefined),
    ),
  );
  return Object.fromEntries(found.filter((p): p is NonNullable<typeof p> => !!p).map((p) => [p.problemId, p.title]));
}

async function systemDesignTitles(id: string): Promise<Titles> {
  const problems = await systemDesignApi.listProblems().catch(() => []);
  const p = problems.find((x) => x.id === id);
  return p ? { [p.id]: p.title } : {};
}

/**
 * Titles for the chosen coding / system design problems, by id. Ids that can't be looked up
 * (no access to the catalog, or the problem was removed) are left out, and callers show the id.
 * Old entries are kept when the ids change; lookups are by id, so they never show the wrong title.
 */
export function useProblemTitles(codingProblemIds: string[] | undefined, systemDesignProblemId: string | null | undefined): Titles {
  const [titles, setTitles] = useState<Titles>({});
  const codingKey = (codingProblemIds ?? []).join(",");
  const sdId = systemDesignProblemId ?? "";

  useEffect(() => {
    const ids = codingKey ? codingKey.split(",") : [];
    if (!ids.length && !sdId) return;
    let live = true;
    Promise.all([ids.length ? codingTitles(ids) : {}, sdId ? systemDesignTitles(sdId) : {}]).then(([a, b]) => {
      if (live) setTitles({ ...a, ...b });
    });
    return () => {
      live = false;
    };
  }, [codingKey, sdId]);

  return titles;
}
