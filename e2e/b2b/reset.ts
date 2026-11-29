import { execFileSync } from "node:child_process";
import path from "node:path";

const core = () => process.env.B2B_CORE_DIR ?? path.resolve(__dirname, "../../../interview-core");
const seed = (flag: string) =>
  execFileSync("npx", ["tsx", "src/scripts/b2b/seedE2E.ts", flag], { cwd: core(), stdio: "pipe", timeout: 120_000 });

/**
 * Full clean-up of B2B test data (QA database only; see seedE2E --reset-links). Runs ONCE per run,
 * from reset.setup.ts, before any spec. Never call it from a spec: specs run in parallel and this
 * deletes every test batch, interview and invitation.
 */
export function resetLinks() {
  seed("--reset-links");
}

/** Only puts student A2 back to "personal only" (safe while other specs run). */
export function unlinkStudentA2() {
  seed("--unlink-student-a2");
}

/** Marks student A1's interview of a published "E2E-T" assignment as finished, with a report and an institute assessment. */
export function seedPhase8Result(assignmentId: string) {
  execFileSync("npx", ["tsx", "src/scripts/b2b/seedE2E.ts", "--phase8-result", assignmentId], { cwd: core(), stdio: "pipe", timeout: 120_000 });
}

/** Two finished, scored institute-practice interviews for student A1 today (analytics and toppers). */
export function seedPhase10Data() {
  execFileSync("npx", ["tsx", "src/scripts/b2b/seedE2E.ts", "--phase10-data"], { cwd: core(), stdio: "pipe", timeout: 120_000 });
}
