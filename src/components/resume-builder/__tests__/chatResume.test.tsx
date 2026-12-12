// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, button, cleanup, click, flush, render, text } from "@/test-utils/render";

const api = vi.hoisted(() => ({ createSession: vi.fn(), getSession: vi.fn(), sendMessage: vi.fn() }));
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

const box = () => document.querySelector<HTMLInputElement | HTMLTextAreaElement>("form input, form textarea")!;
const type = (value: string) =>
  act(() => {
    const el = box();
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), "value")!.set!.call(el, value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
const submit = () => act(() => void document.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));

it("what you type while the assistant is answering stays", async () => {
  api.getSession.mockResolvedValue(session("s1", "active", "I worked at Acme"));
  let answer = (_: unknown) => {};
  api.sendMessage.mockReset().mockReturnValue(new Promise((resolve) => (answer = resolve)));
  await open();
  type("Cashier at Corner Shop");
  submit();
  type("My project is Till Tracker");
  answer(session("s1", "active", "Cashier at Corner Shop"));
  await flush();
  expect(box().value).toBe("My project is Till Tracker");
});

it("Skip & build sends the answer still in the box first", async () => {
  api.getSession.mockResolvedValue(session("s1", "active", "I worked at Acme"));
  api.sendMessage.mockReset().mockResolvedValue(session("s1", "active", "ok"));
  await open();
  type("My project is Till Tracker");
  click(button(/Skip & build/));
  await flush();
  expect(api.sendMessage.mock.calls.map(([, content, action]) => [content, action])).toEqual([["My project is Till Tracker", undefined], ["", "skip_and_build"]]);
  api.sendMessage.mockReset().mockRejectedValue(new Error("offline"));
  type("And a certificate");
  click(button(/Skip & build/));
  await flush();
  expect(api.sendMessage).toHaveBeenCalledTimes(1);
  expect(box().value).toBe("And a certificate");
});
