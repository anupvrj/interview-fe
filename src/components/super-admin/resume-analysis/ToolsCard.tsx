import type { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import type { AdminEditorFeatureRow } from "@/lib/api";
import { StatusRow } from "./StatusRow";
import type { SaveState } from "./types";

type ToolsCardProps = SaveState & {
  description: string;
  features: AdminEditorFeatureRow[];
};

/** Buttons and AI steps in an editor tab. Hidden for people their status leaves out; the server refuses them too. */
export function ToolsCard({ description, features, savingKey, save }: ToolsCardProps) {
  return (
    <Card>
      <CardContent className="p-5">
        <SectionHeading title="Tools" description={description} />
        <div className="divide-y divide-border">
          {features.map((feature) => (
            <StatusRow
              key={feature.id}
              id={feature.id}
              label={feature.label}
              description={feature.description}
              tags={feature.usesAi ? <Badge variant="info">AI</Badge> : null}
              status={feature.status}
              saving={savingKey === feature.id}
              locked={savingKey !== null}
              onChange={(status) => save(feature.id, { kind: "feature", id: feature.id, status }, `${feature.label}: ${status}`)}
            />
          ))}
        </div>
      </CardContent>
    </Card>
  );
}

export function SectionHeading({ title, description, aside }: { title: string; description?: string; aside?: ReactNode }) {
  return (
    <div className="mb-1 flex items-start justify-between gap-3">
      <div>
        <h3 className="text-[15px] font-semibold text-foreground">{title}</h3>
        {description ? <p className="mt-0.5 text-xs text-muted-foreground">{description}</p> : null}
      </div>
      {aside}
    </div>
  );
}
