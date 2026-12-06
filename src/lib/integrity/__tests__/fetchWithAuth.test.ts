// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { setAuthTokenGetter } from "@/lib/api";
import { fetchWithAuth } from "../IntegrityTelemetryClient";

describe("integrity fetchWithAuth (Phase 11 C1)", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    delete (window as unknown as { Clerk?: unknown }).Clerk;
    localStorage.clear();
  });

  it("sends only the Bearer token and retries a 401 once with a fresh Clerk token", async () => {
    localStorage.setItem("clerk-user-id", "user_someone");
    setAuthTokenGetter(async () => "stale");
    (window as unknown as { Clerk: unknown }).Clerk = { session: { getToken: vi.fn().mockResolvedValue("fresh") } };
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response("{}", { status: 401 }))
      .mockResolvedValueOnce(new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const res = await fetchWithAuth("http://api.test/x", { method: "POST", body: "{}" });
    expect(res.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const h1 = fetchMock.mock.calls[0][1].headers as Record<string, string>;
    const h2 = fetchMock.mock.calls[1][1].headers as Record<string, string>;
    expect(h1.Authorization).toBe("Bearer stale");
    expect(h2.Authorization).toBe("Bearer fresh");
    expect(h1["x-user-id"]).toBeUndefined();
  });

  it("does not retry other statuses", async () => {
    setAuthTokenGetter(async () => "tok");
    const fetchMock = vi.fn().mockResolvedValue(new Response("{}", { status: 403 }));
    vi.stubGlobal("fetch", fetchMock);
    await fetchWithAuth("http://api.test/x", { method: "POST" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
