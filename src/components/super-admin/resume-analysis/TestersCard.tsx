import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { SectionHeading } from "./ToolsCard";
import type { SaveState } from "./types";

const parse = (text: string) => text.split(/[\s,]+/).map((v) => v.trim()).filter(Boolean);

/** People who also get Enabled items, for trying a check on real resumes before it goes live. */
export function TestersCard({ testers, savingKey, save }: SaveState & { testers: string[] }) {
  const [draft, setDraft] = useState(testers.join("\n"));
  useEffect(() => setDraft(testers.join("\n")), [testers]);

  const changed = parse(draft).join(",") !== testers.join(",");
  const saving = savingKey === "testers";

  return (
    <Card>
      <CardContent className="p-5">
        <SectionHeading
          title="Testers"
          description="Emails or user ids, one per line. They get Enabled checks and tools, like admins. Disabled stays Super Admin only."
          aside={<span className="text-xs tabular-nums text-muted-foreground">{testers.length} testers</span>}
        />
        <Textarea
          aria-label="Testers"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          rows={3}
          placeholder={"qa@example.com\nuser_2abc…"}
          className="mt-2 font-mono text-xs"
        />
        <div className="mt-2 flex justify-end">
          <Button
            type="button"
            size="sm"
            disabled={!changed || savingKey !== null}
            onClick={() => save("testers", { testers: parse(draft) }, "Testers saved")}
          >
            {saving ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : null}
            Save testers
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
