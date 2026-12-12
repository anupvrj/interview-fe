import type { ResumeAnalysisSettingsPatch } from "@/lib/api";

/** Saves one change. `key` marks which row shows the spinner. */
export type SaveChange = (key: string, patch: ResumeAnalysisSettingsPatch, label: string) => void;

export type SaveState = {
  /** The row being saved, if any. */
  savingKey: string | null;
  save: SaveChange;
};
