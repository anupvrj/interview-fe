import { describe, expect, it, vi } from "vitest";

vi.mock("next/font/google", () => {
  const font = () => ({ className: "", variable: "", style: {} });
  return { Geist: font, Geist_Mono: font, Caveat: font };
});
import { parseEmails } from "../TeamManager";

describe("parseEmails", () => {
  it("splits, lower-cases and de-duplicates pasted emails", () => {
    expect(parseEmails("Priya@Dhee.edu, rahul@dhee.edu; priya@dhee.edu\nnot-an-email")).toEqual({ emails: ["priya@dhee.edu", "rahul@dhee.edu"], invalid: ["not-an-email"] });
  });
});
