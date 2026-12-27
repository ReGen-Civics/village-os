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

const repo = vi.hoisted(() => ({
  holders: {} as Record<string, string[]>,
  /** Whether the applicant has a link to book the open conversation with, and whether anybody holds its role. */
  links: true,
  held: true,
  /** How many days it has been open, since a person's yes (null: nobody has said it), and since the time said for the call (below zero: still ahead). */
  open: 6,
  yes: 6 as number | null,
  call: null as number | null,
  writes: [] as unknown[][],
}));
vi.mock("./variables", () => ({
  numberVar: () => 0,
  stringVar: (key: string) => (key === "org.reference_followup_role" ? "r-follow" : ""),
}));
vi.mock("./applicationReview", () => ({
  isApplicant: async () => false,
  scorecardHref: (ref: string) => `/score/${ref}`,
  stepBookingOf: async () => ({ label: "", links: repo.links ? [{ url: "https://cal.example.test/ops" }] : [], held: repo.held }),
  tellInterviewers: async (_deps: unknown, ...said: unknown[]) => void repo.writes.push(said),
}));
vi.mock("../repos/openProposals", () => ({ readOpenProposal: async () => ({ name: "Ana Reyes" }) }));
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
  interviewsOf: async () => [{ id: 7, state: "open", openedAt: new Date(NOW.getTime() - repo.open * DAY), roleId: "r-gate", position: 1, bookedAt: repo.call === null ? null : new Date(NOW.getTime() - repo.call * DAY), minutes: 30 }],
  liveHoldersOfRole: async (_p: unknown, roleId: string) => repo.holders[roleId] ?? [],
  stepsOf: async () => [{ kind: "confirmed", detail: { roleIds: ["r-gate", "r-seed"] } }, ...(repo.yes === null ? [] : [{ kind: "shortlist", at: new Date(NOW.getTime() - repo.yes * DAY), detail: { answer: "yes" } }])],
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
    Object.assign(repo, { holders: { "r-gate": ["u-gate"], "r-follow": ["u-follow"] }, links: true, held: true, open: 6, yes: 6, call: null, writes: [] });
  });
  const reminded: number[] = [];
  const run = async () => {
    reminded.length = 0;
    await nudgeTick({
      tellApplicant: Object.assign(async () => {}, { nudge: async (_ref: string, id: number) => { reminded.push(id); return true; } }),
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

  it("a conversation whose time has passed goes to the role holding it", async () => {
    repo.call = 3;
    await run();
    expect(about(`app:${REF}:nudge:conversation:`)).toEqual([
      {
        userId: "u-gate",
        type: "application_interview_turn",
        title: "A conversation for Gate Keeper, Seed Keeper has been open 6 days. If you have talked, write it up",
        link: `/score/${REF}`,
        actorUserId: null,
        dedupeKey: `app:${REF}:nudge:conversation:7:held:u-gate`,
      },
    ]);
  });

  // THE BELL FOLLOWS WHOSE TURN IT IS (23 Dec 2026). On the third day the role read "not written up yet" while the applicant had
  // still to book, and while it was to write with times itself.
  /** What the role hears, by its key, when these are the facts. The yes is as old as the opening unless a case says otherwise. */
  const said = async (facts: Partial<typeof repo>) => {
    Object.assign(repo, { links: true, held: true, open: 6, yes: facts.open ?? 6, call: null, writes: [] }, facts);
    told.length = 0;
    await run();
    return [...about(`app:${REF}:nudge:conversation:`).map((n) => n.dedupeKey.split(":").at(-2)), ...repo.writes.map((w) => (w.at(-1) as { timesOnly: string }).timesOnly)];
  };

  it("says nothing to the role until the conversation is theirs, and then says which thing is", async () => {
    // The applicant books: they are reminded on the third day, and the role is asked only once they have been silent three more.
    expect(await said({ open: 2 })).toEqual([]);
    expect(reminded).toEqual([]);
    expect(await said({ open: 5 })).toEqual([]);
    expect(reminded).toEqual([7]);
    expect(await said({ open: 6 })).toEqual(["books"]);
    // Nobody can book it: the role was to write with times, so that is what it hears again, and never "write it up".
    expect(await said({ links: false, open: 2 })).toEqual([]);
    expect(await said({ links: false, open: 3 })).toEqual(["again"]);
    expect(repo.writes[0]).toEqual([REF, 1, "r-gate", 30, "Ana", { quietApplicant: true, timesOnly: "again" }]);
    // The call was two days ago, however long the conversation stood open before it.
    expect(await said({ open: 40, call: 2 })).toEqual([]);
    expect(await said({ open: 40, call: 3 })).toEqual(["held"]);
    // A call still ahead, a role nobody holds, and no yes yet: nobody is told it is theirs.
    expect(await said({ open: 60, call: -2 })).toEqual([]);
    expect(await said({ open: 60, held: false })).toEqual([]);
    expect(await said({ open: 60, yes: null })).toEqual([]);
  });

  it("counts the role's days from a person's yes: the conversation opened long before anybody could book it", async () => {
    expect(await said({ open: 60, yes: 5 })).toEqual([]);
    // CONTROL: one day later it is theirs.
    expect(await said({ open: 60, yes: 6 })).toEqual(["books"]);
  });

  it("counts the applicant's days from the yes too: their one reminder never goes within the hour of the booking letter", async () => {
    await said({ open: 60, yes: 0 });
    expect(reminded).toEqual([]);
    await said({ open: 60, yes: 2 });
    expect(reminded).toEqual([]);
    // CONTROL: three days after the letter that gave them the link, it goes (the lead, 25 Dec 2026).
    await said({ open: 60, yes: 3 });
    expect(reminded).toEqual([7]);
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
