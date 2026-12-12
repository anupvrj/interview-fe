import { describe, expect, it } from "vitest";
import { dateOfBirthForStorage } from "../dateOfBirth";

describe("dateOfBirthForStorage", () => {
  it("turns the page's DD-MM-YYYY back into YYYY-MM-DD", () => {
    expect(dateOfBirthForStorage("12-04-1999")).toBe("1999-04-12");
    expect(dateOfBirthForStorage(" 5/7/2001 ")).toBe("2001-07-05");
    expect(dateOfBirthForStorage("12.04.1999")).toBe("1999-04-12");
  });
  it("keeps anything else as typed", () => {
    expect(dateOfBirthForStorage("April 1999")).toBe("April 1999");
    expect(dateOfBirthForStorage("31-13-1999")).toBe("31-13-1999");
  });
});
