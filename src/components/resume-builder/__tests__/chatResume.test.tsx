// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, flush, render, text } from "@/test-utils/render";

const api = vi.hoisted(() => ({ createSession: vi.fn(), getSession: vi.fn() }));
vi.mock("@/lib/api", () => ({ resumeBuilderChatApi: api }));

import { ResumeBuilderChatPanel } from "../ResumeBuilderChatPanel";

const session = (sessionId: string, status: string, content: string) => ({ sessionId, status, mode: "chat", messages: [{ role: "user", content, createdAt: "2026-12-11T00:00:00Z" }] });

Element.prototype.scrollTo = () => undefined;
beforeEach(() => {
  api.createSession.mockReset().mockResolvedValue(session("new", "active", "fresh chat"));
  api.getSession.mockReset();
});
afterEach(cleanup);

const open = async () => {
  render(<ResumeBuilderChatPanel templateId="t" onReady={() => {}} onBack={() => {}} resumeSessionId="s1" />);
  await flush();
};

it("after a refresh the chat carries on", async () => {
  api.getSession.mockResolvedValue(session("s1", "active", "I worked at Acme"));
  await open();
  expect(text()).toContain("I worked at Acme");
  expect(api.createSession).not.toHaveBeenCalled();
});

it("a chat that is finished or gone starts afresh", async () => {
  api.getSession.mockResolvedValue(session("s1", "ready_for_build", "I worked at Acme"));
  await open();
  expect(text()).toContain("fresh chat");
  cleanup();
  api.getSession.mockRejectedValue(new Error("404"));
  await open();
  expect(text()).toContain("fresh chat");
});
