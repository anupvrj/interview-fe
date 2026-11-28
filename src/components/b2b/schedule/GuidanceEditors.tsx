"use client";

import { useRef } from "react";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { controlClass } from "@/components/b2b/form";
import type { ScheduleQuestion, ScheduleTopic } from "@/lib/b2b/api";
import { LIMITS, TOPIC_DEPTHS, TOPIC_WEIGHTS, moveItem, newQuestion, newTopic } from "@/lib/b2b/scheduleForm";
import { cn } from "@/lib/utils";

const DEPTH_LABEL: Record<ScheduleTopic["depth"], string> = { basic: "Basic", intermediate: "Intermediate", advanced: "Advanced" };

function EditorShell({ title, hint, error, count, max, children, onAdd, addLabel }: {
  title: string;
  hint: string;
  error?: string;
  count: number;
  max: number;
  children: React.ReactNode;
  onAdd: () => void;
  addLabel: string;
}) {
  return (
    <fieldset className="min-w-0 space-y-3 sm:col-span-2" aria-invalid={!!error}>
      <legend className="w-full">
        <span className="flex items-center justify-between gap-2">
          <span className="text-[14px] font-semibold text-foreground">{title}</span>
          <span className="text-[12px] tabular-nums text-muted-foreground">
            {count} / {max}
          </span>
        </span>
        <span className="mt-0.5 block text-[12.5px] text-muted-foreground">{hint}</span>
      </legend>
      {children}
      {error ? (
        <p role="alert" className="text-[12px] font-medium text-destructive">
          {error}
        </p>
      ) : null}
      <Button type="button" variant="outline" onClick={onAdd} disabled={count >= max} className="h-10 rounded-xl max-sm:w-full">
        <Plus className="mr-2 size-4" aria-hidden />
        {addLabel}
      </Button>
    </fieldset>
  );
}

/** Topics the AI should cover: name, how much weight (1–5) and how deep. */
export function TopicsEditor({ topics, onChange, error }: { topics: ScheduleTopic[]; onChange: (next: ScheduleTopic[]) => void; error?: string }) {
  const set = (i: number, patch: Partial<ScheduleTopic>) => onChange(topics.map((t, j) => (j === i ? { ...t, ...patch } : t)));
  return (
    <EditorShell
      title="Topics to cover"
      hint="The interviewer spends more time on topics with a higher weight, at the depth you pick."
      error={error}
      count={topics.length}
      max={LIMITS.topics}
      onAdd={() => onChange([...topics, newTopic()])}
      addLabel="Add topic"
    >
      {topics.length ? (
        <ul className="space-y-2">
          {topics.map((t, i) => (
            <li key={i} className="grid gap-2 rounded-xl border border-border bg-background/60 p-3 sm:grid-cols-[minmax(0,1fr)_120px_150px_auto] sm:items-center">
              <input
                value={t.name}
                onChange={(e) => set(i, { name: e.target.value })}
                placeholder="e.g. SQL joins"
                aria-label={`Topic ${i + 1} name`}
                maxLength={LIMITS.topicName}
                className={cn(controlClass, "h-10")}
              />
              <select value={t.weight} onChange={(e) => set(i, { weight: Number(e.target.value) as ScheduleTopic["weight"] })} aria-label={`Topic ${i + 1} weight`} className={cn(controlClass, "h-10")}>
                {TOPIC_WEIGHTS.map((w) => (
                  <option key={w} value={w}>
                    Weight {w}
                  </option>
                ))}
              </select>
              <select value={t.depth} onChange={(e) => set(i, { depth: e.target.value as ScheduleTopic["depth"] })} aria-label={`Topic ${i + 1} depth`} className={cn(controlClass, "h-10")}>
                {TOPIC_DEPTHS.map((d) => (
                  <option key={d} value={d}>
                    {DEPTH_LABEL[d]}
                  </option>
                ))}
              </select>
              <Button type="button" variant="ghost" size="icon" onClick={() => onChange(topics.filter((_, j) => j !== i))} aria-label={`Remove topic ${i + 1}`} className="justify-self-end">
                <Trash2 className="size-4" aria-hidden />
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="rounded-xl border border-dashed border-border px-4 py-3 text-[13px] text-muted-foreground">No topics yet. Without topics the interviewer follows the usual plan for this type.</p>
      )}
    </EditorShell>
  );
}

/** Questions the AI should ask, in order; required ones are asked first. Reorder with the arrow buttons. */
export function QuestionsEditor({ questions, onChange, error }: { questions: ScheduleQuestion[]; onChange: (next: ScheduleQuestion[]) => void; error?: string }) {
  const listRef = useRef<HTMLUListElement>(null);
  const set = (i: number, patch: Partial<ScheduleQuestion>) => onChange(questions.map((q, j) => (j === i ? { ...q, ...patch } : q)));
  const move = (i: number, dir: -1 | 1) => {
    const next = moveItem(questions, i, dir);
    if (next === questions) return;
    onChange(next);
    // Keep keyboard focus on the same arrow of the moved question.
    requestAnimationFrame(() => listRef.current?.querySelector<HTMLButtonElement>(`[data-move="${i + dir}:${dir}"]`)?.focus());
  };
  return (
    <EditorShell
      title="Questions to ask"
      hint="The interviewer asks these in its own words, required ones first. Students are not told the questions came from you."
      error={error}
      count={questions.length}
      max={LIMITS.questions}
      onAdd={() => onChange([...questions, newQuestion()])}
      addLabel="Add question"
    >
      {questions.length ? (
        <ul ref={listRef} className="space-y-2">
          {questions.map((q, i) => (
            <li key={i} className="rounded-xl border border-border bg-background/60 p-3">
              <div className="flex items-start gap-2">
                <span className="mt-2.5 w-6 shrink-0 text-right font-mono text-[12px] text-muted-foreground" aria-hidden>
                  {i + 1}.
                </span>
                <div className="min-w-0 flex-1">
                  <textarea
                    value={q.text}
                    onChange={(e) => set(i, { text: e.target.value })}
                    rows={2}
                    maxLength={LIMITS.questionText}
                    placeholder="e.g. Walk me through a project you are proud of."
                    aria-label={`Question ${i + 1}`}
                    className={cn(controlClass, "h-auto min-h-[64px] resize-y py-2 leading-relaxed")}
                  />
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                    <label className="inline-flex cursor-pointer items-center gap-2 text-[13px] text-foreground">
                      <button
                        type="button"
                        role="switch"
                        aria-checked={q.required}
                        aria-label={`Question ${i + 1} is required`}
                        onClick={() => set(i, { required: !q.required })}
                        className={cn(
                          "relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40",
                          q.required ? "bg-primary" : "bg-muted-foreground/30",
                        )}
                      >
                        <span className={cn("inline-block size-4 rounded-full bg-white shadow transition-transform", q.required ? "translate-x-[18px]" : "translate-x-0.5")} />
                      </button>
                      <span aria-hidden>{q.required ? "Required" : "Optional"}</span>
                    </label>
                    <span className="text-[11.5px] tabular-nums text-muted-foreground">
                      {q.text.length} / {LIMITS.questionText}
                    </span>
                  </div>
                </div>
                <div className="flex shrink-0 flex-col gap-1">
                  <Button type="button" variant="ghost" size="icon" className="size-8" data-move={`${i}:-1`} disabled={i === 0} onClick={() => move(i, -1)} aria-label={`Move question ${i + 1} up`}>
                    <ArrowUp className="size-4" aria-hidden />
                  </Button>
                  <Button type="button" variant="ghost" size="icon" className="size-8" data-move={`${i}:1`} disabled={i === questions.length - 1} onClick={() => move(i, 1)} aria-label={`Move question ${i + 1} down`}>
                    <ArrowDown className="size-4" aria-hidden />
                  </Button>
                  <Button type="button" variant="ghost" size="icon" className="size-8" onClick={() => onChange(questions.filter((_, j) => j !== i))} aria-label={`Remove question ${i + 1}`}>
                    <Trash2 className="size-4" aria-hidden />
                  </Button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="rounded-xl border border-dashed border-border px-4 py-3 text-[13px] text-muted-foreground">No questions yet. Add the ones every student must be asked.</p>
      )}
    </EditorShell>
  );
}
