"use client";

import { useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { toast } from "sonner";
import { B2BPage, PageHero, SectionCard } from "@/components/b2b";
import { ManageRubricsGate, rubricsHref } from "@/components/b2b/rubrics/RubricNav";
import { RubricForm } from "@/components/b2b/rubrics/RubricForm";
import { emptyRubricForm } from "@/components/b2b/rubrics/rubricModel";
import { useRubricTypeLabels } from "@/components/b2b/rubrics/useRubricTypeLabels";
import { rubricApi } from "@/lib/b2b/api";

/** Write a new scoring rubric. */
export default function NewRubricPage() {
  const { institutionId } = useParams() as { institutionId: string };
  const router = useRouter();
  const typeLabels = useRubricTypeLabels(institutionId);
  const [initial] = useState(emptyRubricForm);
  const base = rubricsHref(institutionId);
  return (
    <B2BPage breadcrumb={[{ label: "Scheduled interviews", href: `/dashboard/institute/${institutionId}/schedules` }, { label: "Rubrics", href: base }, { label: "New" }]}>
      <PageHero
        eyebrow="Rubric"
        title="New"
        accent="rubric"
        description="List what each student should be scored on and how much each part counts. The AI interviewer gives students room to show these, and the results score each one with quotes from the interview."
      />
      <ManageRubricsGate institutionId={institutionId}>
        <SectionCard>
          <RubricForm
            initial={initial}
            typeLabels={typeLabels}
            submitLabel="Create rubric"
            cancelHref={base}
            onSubmit={async (input) => {
              const dto = await rubricApi.create(institutionId, input);
              toast.success(`${dto.name} created`);
              router.push(base);
            }}
          />
        </SectionCard>
      </ManageRubricsGate>
    </B2BPage>
  );
}
