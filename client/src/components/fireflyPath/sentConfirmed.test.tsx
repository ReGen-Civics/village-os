// @vitest-environment jsdom
/**
 * CONFIRMED AS IT WAS SENT (the lead's Q4 and Q3, 7 Dec 2026). A send from an address the device already proved at
 * the entrance is answered `confirmed: true`, and the page goes straight to Confirmed with its dated steps, the status
 * link and the profile: no "Check your email". Any other send still reads "Check your email". And the path strip of a
 * proved visitor reads their confirmed applications, which take them to their own list.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { VISITOR_APPLICATIONS_PATH } from "@shared/yourPath";

vi.mock("@/components/Layout", () => ({ default: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("@/contexts/AuthContext", () => ({ useOptionalAuth: () => ({ user: null }), useAuth: () => ({ user: null, loading: false }) }));

import { SentThreshold, confirmedFrom, type SentNote } from "./Thresholds";
import { visitorPath } from "@/lib/usePath";
import { visitorProposals } from "@/lib/visitorPathRead";

afterEach(() => cleanup());

const base: SentNote = { message: "Check rowan@example.test.", to: "rowan@example.test", at: new Date("2026-12-07T18:00:00Z"), replyMoons: 1 };
const STATUS = "/application-status/op-0123456789abcdef0123?token=abc";

describe("a send the server confirmed at once", () => {
  it("reads only a status page of its own and checked steps from the answer, and nothing unless it says confirmed", () => {
    expect(confirmedFrom({ sent: true })).toEqual({});
    expect(confirmedFrom({ confirmed: true, statusPath: "https://elsewhere.example/x", steps: [{ key: "k", name: "First reply", when: "by Friday" }, { bad: 1 }] })).toEqual({
      confirmed: true,
      statusPath: null,
      steps: [{ key: "k", name: "First reply", when: "by Friday" }],
    });
    expect(confirmedFrom({ confirmed: true, statusPath: STATUS }).statusPath).toBe(STATUS);
    // What the page may promise rides only when the server says it: the profile that shows it, and a letter that did not go.
    expect(confirmedFrom({ confirmed: true, statusPath: STATUS, inProfile: true, emailed: false })).toMatchObject({ inProfile: true, emailed: false });
    expect(confirmedFrom({ confirmed: true, statusPath: STATUS, inProfile: "yes" })).not.toHaveProperty("inProfile");
  });

  it("opens on Confirmed, with the dated steps, the status link and the profile, and no Check your email", async () => {
    render(<SentThreshold sent={{ ...base, ...confirmedFrom({ confirmed: true, statusPath: STATUS, inProfile: true, steps: [{ key: "first_reply", name: "First reply", when: "by Friday 11 December" }] }) }} roles={[]} onFixAddress={() => {}} />);
    expect(await screen.findByRole("heading", { name: "Confirmed" })).toBeTruthy();
    expect(document.querySelector('[data-threshold="confirmed"]')).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Check your email" })).toBeNull();
    expect(screen.getByText("First reply")).toBeTruthy();
    expect((document.querySelector("[data-status-link]") as HTMLAnchorElement).getAttribute("href")).toBe(STATUS);
    expect((document.querySelector("[data-profile-link]") as HTMLAnchorElement).getAttribute("href")).toBe(VISITOR_APPLICATIONS_PATH);
  });

  it("CONTROL: a send the server did not confirm still asks them to check their email", async () => {
    render(<SentThreshold sent={{ ...base, ...confirmedFrom({ sent: true }) }} roles={[]} onFixAddress={() => {}} />);
    expect(await screen.findByRole("heading", { name: "Check your email" })).toBeTruthy();
    expect(document.querySelector('[data-threshold="confirmed"]')).toBeNull();
  });
});

describe("the path strip of a proved visitor", () => {
  it("reads only their confirmed applications, each followed on their own list", () => {
    const facts = visitorProposals({ applications: [{ id: "op-1", status: "confirmed" }, { id: "op-2", status: "unconfirmed" }, { id: "op-3", status: "withdrawn" }] });
    expect(facts.map((p) => [p.ref, p.status, p.statusHref])).toEqual([["op-1", "confirmed", VISITOR_APPLICATIONS_PATH]]);
    expect(visitorProposals(null)).toEqual([]);
  });

  it("moves on from Arriving once one is confirmed, and stays arriving with none (control)", () => {
    expect(visitorPath(new Date("2026-12-07T18:00:00Z"), visitorProposals({ applications: [{ id: "op-1", status: "confirmed" }] }))).toMatchObject({ state: "in-review", visitor: true, step: { href: VISITOR_APPLICATIONS_PATH } });
    expect(visitorPath(new Date("2026-12-07T18:00:00Z")).state).toBe("visitor");
  });
});
