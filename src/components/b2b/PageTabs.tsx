"use client";

import { useId, useRef } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { cn } from "@/lib/utils";

/** Section tabs kept in the URL (?tab=…) so a tab survives reloads and can be shared. */
export function usePageTab<K extends string>(keys: readonly K[], fallback: K): [K, (k: K) => void] {
  const search = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const raw = search.get("tab") as K | null;
  const tab = raw && keys.includes(raw) ? raw : fallback;
  const setTab = (k: K) => {
    const next = new URLSearchParams(search.toString());
    if (k === fallback) next.delete("tab");
    else next.set("tab", k);
    const qs = next.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  };
  return [tab, setTab];
}

/** Ids shared by a tab and its panel, so `aria-controls` / `aria-labelledby` line up. */
export const pageTabIds = (idBase: string, key: string) => ({ tab: `${idBase}-tab-${key}`, panel: `${idBase}-panel-${key}` });

/**
 * WAI-ARIA tabs: one tab stop (roving tabindex), Arrow Left/Right, Home and End move between tabs
 * and select them (automatic activation). Pass `idBase` and wrap the content in `<PageTabPanel>`
 * with the same `idBase` to link each tab to its panel.
 */
export function PageTabs<K extends string>({
  tabs,
  value,
  onChange,
  label,
  idBase,
}: {
  tabs: readonly { key: K; label: string; count?: number }[];
  value: K;
  onChange: (k: K) => void;
  label: string;
  idBase?: string;
}) {
  const autoId = useId();
  const base = idBase ?? `tabs${autoId.replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const refs = useRef(new Map<K, HTMLButtonElement>());

  const onKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    const i = tabs.findIndex((t) => t.key === value);
    let next = -1;
    if (e.key === "ArrowRight") next = (i + 1) % tabs.length;
    else if (e.key === "ArrowLeft") next = (i - 1 + tabs.length) % tabs.length;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = tabs.length - 1;
    if (next < 0) return;
    e.preventDefault();
    const key = tabs[next].key;
    onChange(key);
    refs.current.get(key)?.focus();
  };

  return (
    <div role="tablist" aria-label={label} className="flex gap-1 overflow-x-auto rounded-xl border border-border bg-background p-1">
      {tabs.map((t) => {
        const selected = value === t.key;
        const ids = pageTabIds(base, t.key);
        return (
          <button
            key={t.key}
            ref={(el) => {
              if (el) refs.current.set(t.key, el);
              else refs.current.delete(t.key);
            }}
            id={ids.tab}
            role="tab"
            type="button"
            aria-selected={selected}
            aria-controls={idBase ? ids.panel : undefined}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(t.key)}
            onKeyDown={onKeyDown}
            className={cn(
              "h-10 shrink-0 rounded-lg px-4 text-[13.5px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
              selected ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {t.label}
            {t.count !== undefined ? <span className={cn("ml-1.5 tabular-nums", selected ? "text-primary-foreground" : "text-muted-foreground")}>{t.count}</span> : null}
          </button>
        );
      })}
    </div>
  );
}

/** The panel for the selected tab, labelled by that tab. */
export function PageTabPanel({ idBase, tabKey, children, className }: { idBase: string; tabKey: string; children: React.ReactNode; className?: string }) {
  const ids = pageTabIds(idBase, tabKey);
  return (
    <div role="tabpanel" id={ids.panel} aria-labelledby={ids.tab} tabIndex={0} className={cn("focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background rounded-xl", className)}>
      {children}
    </div>
  );
}
