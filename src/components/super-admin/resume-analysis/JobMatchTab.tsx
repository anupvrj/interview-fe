import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import type { AdminResumeAnalysisSettings } from "@/lib/api";
import { StatusRow } from "./StatusRow";
import { SectionHeading, ToolsCard } from "./ToolsCard";
import type { SaveState } from "./types";

export function JobMatchTab({ data, savingKey, save }: SaveState & { data: AdminResumeAnalysisSettings }) {
  return (
    <div className="space-y-6">
      <ToolsCard
        description="Buttons and AI steps in the editor's Job match tab."
        features={data.features.filter((f) => f.tab === "jobMatch")}
        savingKey={savingKey}
        save={save}
      />

      <Card data-testid="job-match-parts">
        <CardContent className="p-5">
          <SectionHeading
            title="Match parts"
            description="What the match score is made of. A part someone doesn't get isn't scored or shown for them; its weight goes to the rest. At least one stays Live or Beta."
          />
          <div className="divide-y divide-border">
            {data.jobMatch.map((part) => (
              <StatusRow
                key={part.id}
                id={part.id}
                label={part.label}
                tags={<Badge variant="neutral">{part.weight}% of match</Badge>}
                status={part.status}
                saving={savingKey === part.id}
                locked={savingKey !== null}
                onChange={(status) => save(part.id, { kind: "jobMatchCheck", id: part.id, status }, `${part.label}: ${status}`)}
              />
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
