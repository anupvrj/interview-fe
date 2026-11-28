// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { clearContextCookie, readContextCookie, writeContextCookie } from "../context";
import { resolveInitialActiveRole } from "@/lib/roles";

afterEach(() => {
  clearContextCookie();
  localStorage.clear();
});

describe("workspace context cookie", () => {
  it("is empty until chosen, then remembers the choice", () => {
    expect(readContextCookie()).toBeNull();
    writeContextCookie("institute");
    expect(readContextCookie()).toBe("institute");
    writeContextCookie("personal");
    expect(readContextCookie()).toBe("personal");
  });

  it("ignores values it doesn't know and can be cleared", () => {
    document.cookie = "ix_ctx=admin; Path=/";
    expect(readContextCookie()).toBeNull();
    writeContextCookie("institute");
    clearContextCookie();
    expect(readContextCookie()).toBeNull();
  });

  it("doesn't confuse a similarly named cookie", () => {
    document.cookie = "xix_ctx=institute; Path=/";
    expect(readContextCookie()).toBeNull();
    document.cookie = "xix_ctx=; Path=/; Max-Age=0";
  });
});

describe("role from the remembered context", () => {
  const staff = { accessRole: "institution_admin" as const, institutionId: "inst1" };

  it("a staff member with both workspaces returns to the one they last used", () => {
    expect(resolveInitialActiveRole(staff, "user_1")).toBeNull();
    writeContextCookie("institute");
    expect(resolveInitialActiveRole(staff, "user_1")).toBe("institution_admin");
    writeContextCookie("personal");
    expect(resolveInitialActiveRole(staff, "user_1")).toBe("candidate");
  });

  it("the cookie never grants a workspace the person doesn't have", () => {
    writeContextCookie("institute");
    expect(resolveInitialActiveRole({ accessRole: "user" }, "user_2")).toBe("candidate");
  });
});
