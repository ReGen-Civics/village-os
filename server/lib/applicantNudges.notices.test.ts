import type { Pool } from "mysql2/promise";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * THE STORED ENGLISH OF THE TEAM NUDGES, word for word (type, title, link, dedupe key). A nudge to the role up next, one to the
 * member who claimed a reference, one to the follow-up role, and the last warning before the close. Notices carry `words` beside
 * this English; this test holds the English itself, so a change to a title, a type or a key shows here, not only in a read of the diff.
 */
const NOW = new Date("2026-12-09T12:00:00Z");
const DAY = 86_400_000;
const REF = "op-0123456789abcdef0123";

const repo = vi.hoisted(() => ({ holders: {} as Record<string, string[]> }));
vi.mock("./variables", () => ({
  numberVar: () => 0,
  stringVar: (key: string) => (key === "org.reference_followup_role" ? "r-follow" : ""),
}));
vi.mock("./applicationReview", () => ({ isApplicant: async () => false, scorecardHref: (ref: string) => `/score/${ref}`, stepBookingOf: async () => ({ label: "", links: [] }) }));
vi.mock("../repos/applicantOnboarding", () => ({
  referencesOf: async () => [
    { id: 3, followedUpAt: null, addedAt: new Date(NOW.getTime() - 4 * DAY), ownerUserId: "u-owner" },
    { id: 4, followedUpAt: null, addedAt: new Date(NOW.getTime() - 5 * DAY), ownerUserId: null },
  ],
}));
vi.mock("../repos/applicationReview", () => ({
  openReviews: async () => [{ ref: REF, confirmedAt: new Date(NOW.getTime() - 80 * DAY) }],
  applicationDeadline: async () => null,
  reviewWindowOpen: () => true,
  reviewWindowOpensAt: () => null,
  recusedUsers: async () => [],
  interviewsOf: async () => [{ id: 7, state: "open", openedAt: new Date(NOW.getTime() - 6 * DAY), roleId: "r-gate", position: 1, bookedAt: null, minutes: 30 }],
  liveHoldersOfRole: async (_p: unknown, roleId: string) => repo.holders[roleId] ?? [],
  stepsOf: async () => [{ kind: "confirmed", detail: { roleIds: ["r-gate", "r-seed"] } }],
  roleNamesById: async () => new Map([["r-gate", "Gate Keeper"], ["r-seed", "Seed Keeper"]]),
  closeClockStartOf: () => new Date(NOW.getTime() - 80 * DAY),
}));
import { nudgeTick } from "./applicantNudges";

describe("the team nudges, in these words", () => {
  const told: any[] = [];
  const admins: any[] = [];
  beforeEach(() => {
    told.length = 0;
    admins.length = 0;
    repo.holders = { "r-gate": ["u-gate"], "r-follow": ["u-follow"] };
  });
  const run = async () => {
    await nudgeTick({
      getPool: () => ({}) as Pool,
      now: () => NOW,
      notify: async (n: any) => {
        const { words: _words, ...english } = n; // `words` is held by the gate; this holds the English
        told.push(english);
        return { fresh: true };
      },
      notifyAdmins: async (...a: unknown[]) => void admins.push(a),
      liveHoldersOf: async () => ["u-placer"],
    } as any);
  };
  const about = (prefix: string) => told.filter((n) => n.dedupeKey.startsWith(prefix));

  it("a conversation open and not written up goes to the role up next", async () => {
    await run();
    expect(about(`app:${REF}:nudge:conversation:`)).toEqual([
      {
        userId: "u-gate",
        type: "application_interview_turn",
        title: "A conversation for Gate Keeper, Seed Keeper has been open 6 days and is not written up yet",
        link: `/score/${REF}`,
        actorUserId: null,
        dedupeKey: `app:${REF}:nudge:conversation:7:u-gate`,
      },
    ]);
  });

  it("a reference not followed up goes to the member who claimed it, or else to the follow-up role", async () => {
    await run();
    expect(about(`app:${REF}:nudge:reference:`)).toEqual([
      {
        userId: "u-owner",
        type: "application_interview_turn",
        title: "A reference for Gate Keeper, Seed Keeper has waited 4 days for its follow-up",
        link: `/score/${REF}`,
        actorUserId: null,
        dedupeKey: `app:${REF}:nudge:reference:3:u-owner`,
      },
      {
        userId: "u-follow",
        type: "application_interview_turn",
        title: "A reference for Gate Keeper, Seed Keeper has waited 5 days for its follow-up",
        link: `/score/${REF}`,
        actorUserId: null,
        dedupeKey: `app:${REF}:nudge:reference:4:u-follow`,
      },
    ]);
  });

  it("the last warning before the close goes to the people who place roles", async () => {
    await run();
    expect(about(`app:${REF}:close-warning:`)).toEqual([
      {
        userId: "u-placer",
        type: "application_stale",
        title: "An application for Gate Keeper, Seed Keeper closes in 10 days unless somebody decides it",
        link: `/score/${REF}`,
        actorUserId: null,
        dedupeKey: `app:${REF}:close-warning:u-placer`,
      },
    ]);
  });
});
