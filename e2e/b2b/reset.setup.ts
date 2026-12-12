import { test as setup } from "@playwright/test";
import { resetLinks } from "./reset";

/** Clean B2B test data once per run (runs alongside the sign-ins, before every B2B spec). */
setup("reset B2B test data", () => {
  setup.setTimeout(150_000);
  resetLinks();
});
