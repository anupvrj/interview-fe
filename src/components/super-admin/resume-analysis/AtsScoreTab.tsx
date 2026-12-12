import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import type { AdminAnalysisCheckRow, AdminResumeAnalysisSettings } from "@/lib/api";
import { countLive } from "./status";
import { StatusRow } from "./StatusRow";
import { SectionHeading, ToolsCard } from "./ToolsCard";
import type { SaveState } from "./types";

type Category = AdminResumeAnalysisSettings["ats"][number];

const SOURCE: Record<AdminAnalysisCheckRow["source"], { label: string; variant: "neutral" | "info" }> = {
  rule: { label: "Rule", variant: "neutral" },
  ai: { label: "AI", variant: "info" },
  both: { label: "Rule + AI", variant: "info" },
};

function weightText(category: Category): string {
  const alone = category.weightStandalone ? `${category.weightStandalone}% of score` : "Not scored";
  const withJob = category.weightWithJob ? `${category.weightWithJob}% with a job` : "not scored with a job";
  const jobOnly = category.checks.some((c) => c.needsJobDescription) ? " · runs only with a job description" : "";
  return `${alone} · ${withJob}${jobOnly}`;
}

function CategoryCard({ category, savingKey, save }: SaveState & { category: Category }) {
  const { live, total } = countLive(category.checks);
  return (
    <Card data-testid={`category-${category.id}`}>
      <CardContent className="p-5">
        <SectionHeading
          title={category.label}
          description={weightText(category)}
          aside={
            <Badge variant={live === total ? "success" : live ? "warning" : "danger"}>
              {live}/{total} live
            </Badge>
          }
        />
        <div className="divide-y divide-border">
          {category.checks.map((check) => (
            <StatusRow
              key={check.id}
              id={check.id}
              label={check.label}
              tags={<Badge variant={SOURCE[check.source].variant}>{SOURCE[check.source].label}</Badge>}
              status={check.status}
              saving={savingKey === check.id}
              locked={savingKey !== null}
              onChange={(status) => save(check.id, { kind: "atsCheck", id: check.id, status }, `${check.label}: ${status}`)}
            />
          ))}
        </div>
      </CardContent>
    </Card>
  );
}

export function AtsScoreTab({ data, savingKey, save }: SaveState & { data: AdminResumeAnalysisSettings }) {
  return (
    <div className="space-y-6">
      <ToolsCard
        description="Buttons and cards in the editor's ATS score tab."
        features={data.features.filter((f) => f.tab === "ats")}
        savingKey={savingKey}
        save={save}
      />
      <section className="space-y-3">
        <SectionHeading
          title="Checks"
          description="A resume is checked with what its owner gets: a check they don't get isn't run (AI checks are left out of the AI call), isn't scored and isn't shown, and its weight goes to the rest."
        />
        <div className="grid gap-4 2xl:grid-cols-2">
          {data.ats.map((category) => (
            <CategoryCard key={category.id} category={category} savingKey={savingKey} save={save} />
          ))}
        </div>
      </section>
    </div>
  );
}
