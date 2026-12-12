// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { act, button, cleanup, click, flush, render, text } from "@/test-utils/render";

vi.mock("@/lib/api", () => ({
  resumeBuilderChatApi: { createSession: async () => ({ sessionId: "s1" }) },
  buildResumeVoiceWsUrl: () => "ws://test",
}));

import { ResumeBuilderVoicePanel } from "../ResumeBuilderVoicePanel";

afterEach(cleanup);

/** The panel, with its conversation started (no microphone). */
async function startConversation() {
  Element.prototype.scrollTo = () => undefined;
  localStorage.setItem("clerk-user-id", "u1");
  let socket: { onmessage?: (e: { data: string }) => void; onclose?: () => void } = {};
  const sent: string[] = [];
  class FakeSocket {
    static OPEN = 1;
    readyState = 1;
    constructor() {
      socket = this as never;
    }
    send(data: string) {
      sent.push(data);
    }
    close() {}
  }
  vi.stubGlobal("WebSocket", FakeSocket);
  Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: { getUserMedia: () => Promise.reject(new Error("Requested device not found")) } });
  render(<ResumeBuilderVoicePanel templateId="t" onReady={() => {}} onBack={() => {}} />);
  await flush();
  click(button("Start voice conversation"));
  act(() => socket.onmessage!({ data: JSON.stringify({ type: "connected" }) }));
  await flush();
  return { sent, receive: (message: object) => act(() => socket.onmessage!({ data: JSON.stringify(message) })), close: () => act(() => socket.onclose!()) };
}

it("no microphone: the interview starts and you can type", async () => {
  const { sent } = await startConversation();
  expect(sent).toContain(JSON.stringify({ type: "start" }));
  expect(document.querySelector("textarea")).not.toBeNull();
  expect(text()).toContain("Type your answers");
});

it("the build fails: you can try it again", async () => {
  const { sent, receive, close } = await startConversation();
  const builds = () => sent.filter((m) => m.includes("end_session")).length;
  click(button("build my resume"));
  receive({ type: "building" });
  receive({ type: "error", message: "The AI is busy" });
  expect(text()).toContain("The AI is busy");
  expect(builds()).toBe(1);
  click(button("build my resume"));
  expect(builds()).toBe(2);
  expect(text()).not.toContain("The AI is busy");
  // Nothing to press once the connection is gone.
  receive({ type: "error", message: "The AI is busy" });
  close();
  expect(() => button("build my resume")).toThrow();
});
