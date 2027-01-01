// @vitest-environment jsdom
/**
 * THE FEEDBACK TAB SAYS A FAILED READ, AND NEVER DRAWS IT AS AN EMPTY LIST (polish after train 148, C4).
 *
 * A read that failed used to leave the list empty, and an empty list reads "Nothing yet. Members send it from the
 * guide's panel...": a failure presented as a fact about the village. A failed read now says what failed and what to
 * do, in the alert's shape, with one press to read again. A read that worked and holds nothing still says "Nothing
 * yet", and a list that has rows draws them.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { FeedbackAdminTab } from "./Admin";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const ITEM = { id: 7, kind: "idea", title: "A bench by the gate", detail: "Somewhere to sit.", status: "new", created_at: "2026-11-27T10:00:00Z", submitter_name: "Ana", page_url: "/map", relayed_at: null, screenshot_file: null };

/** The feedback read answers each time with the next of these: a status and a body, or a thrown network failure. */
function answers(...list: Array<{ status: number; body?: unknown } | "network">) {
  let n = 0;
  const calls: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: any) => {
      calls.push(String(url));
      const a = list[Math.min(n++, list.length - 1)];
      if (a === "network") throw new TypeError("Failed to fetch");
      return { ok: a.status >= 200 && a.status < 300, status: a.status, json: async () => a.body ?? {} };
    }),
  );
  return calls;
}

const NOTHING = "Nothing yet. Members send it from the guide's panel in the corner (Share feedback), or from the footer's Report a Bug link.";

describe("the feedback tab's read", () => {
  it.each([
    ["a refusal", { status: 403, body: { error: "forbidden" } }],
    ["a server error", { status: 500, body: { error: "boom" } }],
    ["an answer with no list in it", { status: 200, body: { relayOn: false } }],
    ["a network failure", "network" as const],
  ])("says it did not load after %s, and never says nothing has come in", async (_what, answer) => {
    answers(answer);
    render(<FeedbackAdminTab password="pw" />);
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("The feedback list didn't load. Try again.");
    expect(screen.queryByText(NOTHING)).toBeNull();
  });

  it("reads again on the press, and then draws what came back", async () => {
    const calls = answers({ status: 500 }, { status: 200, body: { items: [ITEM], relayOn: false } });
    render(<FeedbackAdminTab password="pw" />);
    await userEvent.click(await screen.findByRole("button", { name: "Try again" }));
    expect(await screen.findByText("A bench by the gate")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(calls.filter((u) => u.endsWith("/admin/feedback"))).toHaveLength(2);
  });

  it("a read that worked and holds nothing still says nothing has come in, and says no failure", async () => {
    answers({ status: 200, body: { items: [], relayOn: false } });
    render(<FeedbackAdminTab password="pw" />);
    expect(await screen.findByText(NOTHING)).toBeTruthy();
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
  });
});
