"use client";

import Link from "next/link";
import { CalendarClock } from "lucide-react";
import { DataTable, EmptyState, StatusBadge, type Column } from "@/components/b2b";
import { passedBadge, scoreText } from "@/components/b2b/results/display";
import { KIND_LABEL, formatDate, interviewBadge, interviewLinks, type ProfileInterview, type ProfileLink } from "./display";

type Props = { rows: ProfileInterview[]; base: string; clerkId: string; who: { name: string; email: string }; timeZone: string };

const rowKey = (r: ProfileInterview) => [r.kind, r.assignmentId, r.interviewId, r.systemDesignSessionId, r.opensAt, r.title].join("|");

function Links({ links }: { links: ProfileLink[] }) {
  if (!links.length) return <span className="text-muted-foreground">—</span>;
  return (
    <span className="flex flex-wrap gap-x-3 gap-y-1">
      {links.map((l) => (
        <Link key={l.href} href={l.href} className="whitespace-nowrap font-medium text-primary hover:underline">
          {l.label}
        </Link>
      ))}
    </span>
  );
}

/** Every interview the student has in the institute: scheduled ones and institute practice, newest first. */
export function InterviewsTable({ rows, base, clerkId, who, timeZone }: Props) {
  const linksOf = (r: ProfileInterview) => interviewLinks(r, base, clerkId, who);
  const columns: Column<ProfileInterview>[] = [
    {
      key: "title",
      header: "Interview",
      cell: (r) => {
        const first = linksOf(r)[0];
        return first ? (
          <Link href={first.href} className="font-semibold text-foreground hover:text-primary hover:underline">
            {r.title}
          </Link>
        ) : (
          <span className="font-semibold">{r.title}</span>
        );
      },
      sortValue: (r) => r.title,
      hideOnMobile: true,
    },
    { key: "kind", header: "Kind", cell: (r) => KIND_LABEL[r.kind], sortValue: (r) => r.kind },
    { key: "type", header: "Type", cell: (r) => r.interviewTypeLabel || "—" },
    {
      key: "status",
      header: "Status",
      cell: (r) => {
        const b = interviewBadge(r.status);
        return <StatusBadge status={b.status} label={b.label} />;
      },
    },
    { key: "completed", header: "Completed", cell: (r) => <span className="whitespace-nowrap text-muted-foreground">{formatDate(r.completedAt, timeZone)}</span>, sortValue: (r) => r.completedAt },
    { key: "report", header: "Report score", align: "right", cell: (r) => <span className="tabular-nums">{scoreText(r.reportScore)}</span>, sortValue: (r) => r.reportScore },
    { key: "rubric", header: "Rubric score", align: "right", cell: (r) => <span className="tabular-nums">{scoreText(r.rubricOverall)}</span>, sortValue: (r) => r.rubricOverall },
    {
      key: "passed",
      header: "Passed",
      cell: (r) => {
        const b = passedBadge(r.passed);
        return b ? <StatusBadge status={b.status} label={b.label} /> : <span className="text-muted-foreground">—</span>;
      },
    },
    { key: "links", header: "Open", cell: (r) => <Links links={linksOf(r)} /> },
  ];

  return (
    <DataTable
      rows={rows}
      columns={columns}
      rowKey={rowKey}
      caption="Interviews"
      pageSize={25}
      // Phones: a plain heading (no link inside the card's button); the "Open" links sit in the card.
      mobileTitle={(r) => r.title}
      empty={<EmptyState icon={CalendarClock} title="No interviews yet" description="Scheduled interviews and institute practice will show here." />}
    />
  );
}
