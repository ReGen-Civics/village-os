// @vitest-environment jsdom
/**
 * THE VISITOR'S APPLICATIONS HAVE AN ADDRESS (ops, 7 Dec 2026): every screen after Send links to
 * /visitor#applications, so the section carries that id and the page brings it into view once it is drawn. A confirmed
 * application says where its steps are.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import VisitorProfile from "./VisitorProfile";

vi.mock("@/components/Layout", () => ({ default: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));

const PROFILE = {
  name: "Rowan",
  email: "rowan@gmail.com",
  whatsapp: null,
  link: null,
  interest: null,
  updates: null,
  verifiedAt: "2026-12-07T00:00:00Z",
  firstSeen: "2026-12-07T00:00:00Z",
  viaGoogle: false,
  applications: [{ id: "op-1", roles: ["Community Building Steward"], status: "confirmed", sentAt: "2026-12-07T00:00:00Z", decidedAt: null, open: true }],
  forms: [],
  pages: [],
  invite: null,
};

let scrolled: Element[] = [];
beforeEach(() => {
  scrolled = [];
  Element.prototype.scrollIntoView = function (this: Element) {
    scrolled.push(this);
  } as typeof Element.prototype.scrollIntoView;
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ profile: PROFILE }), { status: 200, headers: { "content-type": "application/json" } })));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
});

describe("/visitor#applications", () => {
  it("lands on the applications, and a confirmed one says where its steps are", async () => {
    window.history.replaceState(null, "", "/visitor#applications");
    render(<VisitorProfile />);
    await screen.findByText("Community Building Steward");
    const section = document.getElementById("applications") as HTMLElement;
    expect(section.querySelector("h2")?.textContent).toBe("Your applications");
    await waitFor(() => expect(scrolled).toContain(section));
    expect(section.querySelector("[data-visitor-status-hint]")?.textContent).toMatch(/status page linked in the email/);
  });

  it("scrolls nowhere without a hash", async () => {
    window.history.replaceState(null, "", "/visitor");
    render(<VisitorProfile />);
    await screen.findByText("Community Building Steward");
    expect(scrolled).toHaveLength(0);
  });
});
