import { describe, expect, it } from "vitest";
import { FORM_ACTS, statusAlready } from "./formActs";

describe("a form's one status system (Rye, no. 34)", () => {
  it("Accept gives accepted and done, Decline gives declined and done", () => {
    expect(FORM_ACTS.accept).toEqual({ status: "accepted", handling: "done", snooze: null });
    expect(FORM_ACTS.decline).toEqual({ status: "declined", handling: "done", snooze: null });
  });
  it("a snooze keeps it reviewing and marks nothing done", () => {
    for (const a of ["tomorrow", "next-week"] as const) {
      expect(FORM_ACTS[a].status).toBe("reviewing");
      expect(FORM_ACTS[a].handling).toBeNull();
      expect(FORM_ACTS[a].snooze).toBe(a);
    }
  });
  it("redirect keeps it in conversation; remove sets no status", () => {
    expect(FORM_ACTS.redirect.status).toBe("in-conversation");
    expect(FORM_ACTS.remove.status).toBeNull();
  });
  it("skips the status route only when the status already is the act's", () => {
    expect(statusAlready("reviewing", "tomorrow")).toBe(true);
    expect(statusAlready(undefined, "tomorrow")).toBe(false);
    expect(statusAlready("accepted", "decline")).toBe(false);
    expect(statusAlready(undefined, "remove")).toBe(false);
  });
});
