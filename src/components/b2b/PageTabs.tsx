"use client";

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

export function PageTabs<K extends string>({ tabs, value, onChange, label }: { tabs: readonly { key: K; label: string; count?: number }[]; value: K; onChange: (k: K) => void; label: string }) {
  return (
    <div role="tablist" aria-label={label} className="flex gap-1 overflow-x-auto rounded-xl border border-border bg-background p-1">
      {tabs.map((t) => (
        <button
          key={t.key}
          role="tab"
          type="button"
          aria-selected={value === t.key}
          onClick={() => onChange(t.key)}
          className={cn("h-10 shrink-0 rounded-lg px-4 text-[13.5px] font-medium transition-colors", value === t.key ? "bg-primary text-white" : "text-muted-foreground hover:text-foreground")}
        >
          {t.label}
          {t.count !== undefined ? <span className={cn("ml-1.5 tabular-nums", value === t.key ? "text-white/80" : "text-muted-foreground")}>{t.count}</span> : null}
        </button>
      ))}
    </div>
  );
}
