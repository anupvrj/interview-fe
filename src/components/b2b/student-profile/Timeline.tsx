"use client";

import Link from "next/link";
import { History } from "lucide-react";
import { EmptyState } from "@/components/b2b";
import { formatTime, groupByDay, timelineHref, type ProfileTimelineItem } from "./display";

type Props = { items: ProfileTimelineItem[]; base: string; clerkId: string; who: { name: string; email: string }; timeZone: string };

/** Activity grouped by day (newest first), each event with its time and, where there is one, a link. */
export function Timeline({ items, base, clerkId, who, timeZone }: Props) {
  if (!items.length) return <EmptyState icon={History} title="No activity yet" description="Joining, interviews and resumes will show here as they happen." />;
  return (
    <ol className="space-y-5" aria-label="Activity by day">
      {groupByDay(items, timeZone).map((day) => (
        <li key={day.key}>
          <h3 className="text-[12px] font-semibold uppercase tracking-wide text-muted-foreground">{day.label}</h3>
          <ul className="mt-2 space-y-2 border-l border-border pl-4">
            {day.items.map((item, i) => {
              const href = timelineHref(item, base, clerkId, who);
              return (
                <li key={`${item.at}-${i}`} className="flex min-w-0 gap-3 text-[13.5px]">
                  <time dateTime={item.at} className="w-11 shrink-0 tabular-nums text-muted-foreground">
                    {formatTime(item.at, timeZone)}
                  </time>
                  {href ? (
                    <Link href={href} className="min-w-0 break-words text-foreground hover:text-primary hover:underline">
                      {item.text}
                    </Link>
                  ) : (
                    <span className="min-w-0 break-words text-foreground">{item.text}</span>
                  )}
                </li>
              );
            })}
          </ul>
        </li>
      ))}
    </ol>
  );
}
