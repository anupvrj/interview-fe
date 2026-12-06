"use client";

import { useParams } from "next/navigation";
import { AnalyticsRecords } from "@/components/b2b/analytics/AnalyticsRecords";

/** The students, interviews or resumes behind one analytics number. */
export default function AnalyticsRecordsPage() {
  const { institutionId } = useParams() as { institutionId: string };
  return <AnalyticsRecords institutionId={institutionId} />;
}
