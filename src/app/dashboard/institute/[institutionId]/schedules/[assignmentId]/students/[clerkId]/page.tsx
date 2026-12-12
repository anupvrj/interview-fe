"use client";

import { useParams } from "next/navigation";
import { StudentResult } from "@/components/b2b/results/StudentResult";

/** One student's admin-only result for a scheduled interview. */
export default function StudentResultPage() {
  const { institutionId, assignmentId, clerkId } = useParams() as { institutionId: string; assignmentId: string; clerkId: string };
  return <StudentResult institutionId={institutionId} assignmentId={decodeURIComponent(assignmentId)} clerkId={decodeURIComponent(clerkId)} />;
}
