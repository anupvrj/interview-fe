// @vitest-environment jsdom
import { beforeEach, expect, it } from "vitest";
import { readDoneCards, saveDoneCards } from "../atsDoneCards";

beforeEach(() => window.sessionStorage.clear());

it("remembers after a refresh which cards were only set aside, so \"Show them\" can bring them back", () => {
  saveDoneCards("k", new Set(["typo#1", "date#1"]), new Set(["date#1"]));
  expect(readDoneCards("k")).toEqual({ done: ["typo#1", "date#1"], aside: ["date#1"] });
});

it("reads the older plain list, and nothing or broken data as empty", () => {
  window.sessionStorage.setItem("old", JSON.stringify(["date#1"]));
  expect(readDoneCards("old")).toEqual({ done: ["date#1"], aside: ["date#1"] });
  window.sessionStorage.setItem("bad", "{");
  for (const key of ["bad", "missing", null]) expect(readDoneCards(key)).toEqual({ done: [], aside: [] });
});
