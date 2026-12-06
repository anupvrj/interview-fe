"use client";

import { useParams } from "next/navigation";
import { AcademicStructurePage } from "@/components/b2b/academic/AcademicStructurePage";

/** Academic structure: degrees, departments, specialisations, sections and academic years. */
export default function InstituteAcademicPage() {
  const { institutionId } = useParams() as { institutionId: string };
  return <AcademicStructurePage institutionId={institutionId} />;
}
