// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, flush, render } from "@/test-utils/render";

const getConfig = vi.fn();
vi.mock("@/lib/api", () => ({ configApi: { getResumeAnalysisConfig: () => getConfig() } }));

const { useResumeAnalysisConfig } = await import("@/hooks/useResumeAnalysisConfig");

let latest: ReturnType<typeof useResumeAnalysisConfig>;
function Probe() {
  latest = useResumeAnalysisConfig();
  return null;
}
const mount = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <Probe />
    </QueryClientProvider>,
  );
const lists = (features: string[] = []) => ({ atsChecks: [], jobMatchChecks: [], features });

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("useResumeAnalysisConfig", () => {
  it("treats every tool as on until the settings load", () => {
    getConfig.mockReturnValue(new Promise(() => {}));
    mount();
    expect(latest.isFeatureOn("fixAllWithAi")).toBe(true);
    expect(latest.betaTools.size).toBe(0);
  });

  it("reports the tools this person doesn't get, and the Beta ones", async () => {
    getConfig.mockResolvedValue({ off: lists(["fixAllWithAi"]), beta: lists(["atsParsePreview"]) });
    mount();
    await flush();
    expect(latest.isFeatureOn("fixAllWithAi")).toBe(false);
    expect(latest.isFeatureOn("peerSkills")).toBe(true);
    expect(latest.betaTools.has("atsParsePreview")).toBe(true);
  });

  it("keeps everything on when the settings can't be loaded", async () => {
    getConfig.mockRejectedValue(new Error("offline"));
    mount();
    await flush();
    expect(latest.isFeatureOn("atsParsePreview")).toBe(true);
  });
});
