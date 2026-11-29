"use client";

import Link from "next/link";
import { FileText } from "lucide-react";
import { DataTable, EmptyState, type Column } from "@/components/b2b";
import { scoreText } from "@/components/b2b/results/display";
import type { StudentProfileDto } from "@/lib/b2b/api";
import { formatDate, resumePreviewHref } from "./display";

type ResumeRow = StudentProfileDto["resumes"][number];

type Props = { rows: ResumeRow[]; base: string; clerkId: string; who: { name: string; email: string }; timeZone: string };

/** Resumes the student made in the institute workspace. "Open" uses the read-only preview on the older reports page. */
export function ResumesTable({ rows, base, clerkId, who, timeZone }: Props) {
  const columns: Column<ResumeRow>[] = [
    { key: "title", header: "Resume", cell: (r) => <span className="font-semibold">{r.title || "Untitled resume"}</span>, sortValue: (r) => r.title },
    { key: "created", header: "Created", cell: (r) => <span className="whitespace-nowrap text-muted-foreground">{formatDate(r.createdAt, timeZone)}</span>, sortValue: (r) => r.createdAt },
    { key: "updated", header: "Last updated", cell: (r) => <span className="whitespace-nowrap text-muted-foreground">{formatDate(r.updatedAt, timeZone)}</span>, sortValue: (r) => r.updatedAt },
    { key: "ats", header: "ATS score", align: "right", cell: (r) => <span className="tabular-nums">{scoreText(r.atsScore)}</span>, sortValue: (r) => r.atsScore },
    {
      key: "open",
      header: "Open",
      cell: (r) => (
        <Link href={resumePreviewHref(base, clerkId, r.resumeId, who)} aria-label={`Open ${r.title || "resume"}`} className="font-medium text-primary hover:underline">
          Open
        </Link>
      ),
    },
  ];
  return (
    <DataTable
      rows={rows}
      columns={columns}
      rowKey={(r) => r.resumeId}
      caption="Resumes"
      pageSize={25}
      empty={<EmptyState icon={FileText} title="No resumes yet" description="Resumes the student makes in the institute workspace will show here." />}
    />
  );
}
