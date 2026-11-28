import { execFileSync } from "node:child_process";
import path from "node:path";

/** Reset the linked-account test user and test invites (QA database only; see seedE2E --reset-links). */
export function resetLinks() {
  const core = process.env.B2B_CORE_DIR ?? path.resolve(__dirname, "../../../interview-core");
  execFileSync("npx", ["tsx", "src/scripts/b2b/seedE2E.ts", "--reset-links"], { cwd: core, stdio: "pipe", timeout: 120_000 });
}
