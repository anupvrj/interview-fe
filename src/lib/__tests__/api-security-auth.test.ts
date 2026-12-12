// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import type { AxiosAdapter, InternalAxiosRequestConfig } from "axios";
import { apiClient, passwordChangeRedirect, setAuthTokenGetter } from "../api";

describe("API auth headers (Phase 11 C1)", () => {
  const original = apiClient.defaults.adapter;
  afterEach(() => {
    apiClient.defaults.adapter = original;
    localStorage.clear();
  });

  it("sends the Bearer token and never the old x-user-id header", async () => {
    localStorage.setItem("clerk-user-id", "user_someone");
    setAuthTokenGetter(async () => "tok_123");
    const calls: InternalAxiosRequestConfig[] = [];
    const adapter: AxiosAdapter = async (config) => {
      calls.push(config);
      return { data: {}, status: 200, statusText: "", headers: {}, config };
    };
    apiClient.defaults.adapter = adapter;
    await apiClient.get("/users/me/profile");
    const headers = calls[0].headers as unknown as Record<string, unknown>;
    expect(headers["Authorization"]).toBe("Bearer tok_123");
    expect(headers["x-user-id"]).toBeUndefined();
  });
});

describe("passwordChangeRedirect (Phase 11 M5)", () => {
  it("sends a PASSWORD_CHANGE_REQUIRED 403 to /change-password", () => {
    expect(passwordChangeRedirect(403, { code: "PASSWORD_CHANGE_REQUIRED" }, "/dashboard")).toBe("/change-password");
  });
  it("stays put on the change-password page and ignores other errors", () => {
    expect(passwordChangeRedirect(403, { code: "PASSWORD_CHANGE_REQUIRED" }, "/change-password")).toBeNull();
    expect(passwordChangeRedirect(403, { code: "FORBIDDEN" }, "/dashboard")).toBeNull();
    expect(passwordChangeRedirect(401, { code: "PASSWORD_CHANGE_REQUIRED" }, "/dashboard")).toBeNull();
    expect(passwordChangeRedirect(403, undefined, "/dashboard")).toBeNull();
  });
});
