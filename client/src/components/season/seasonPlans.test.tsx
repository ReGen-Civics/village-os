// @vitest-environment jsdom
/**
 * Season plans RC1, rendered: everyone's plans and your own plan (the Season
 * and Your plan tabs of /season since the season fold), the profile section
 * and the banner line.
 *
 *   - a guest answered 401 reads the members line and no plan;
 *   - the village page draws the cards in the order the server sends (by name),
 *     "7 of 9 have filed" and "Not filed yet" by name;
 *   - your page offers Carry on into the member door for this season, Hand it
 *     back, and files with one button;
 *   - another member's profile section draws nothing on a 401;
 *   - the banner says "Plan your season" only to a signed-in member while the
 *     window is open.
 *
 * Every name is made up.
 */
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";

let signedIn: { id: string } | null = { id: "u-ana" };
let season: any = null;

vi.mock("@/components/Layout", () => ({
  default: ({ children }: { children: ReactNode }) => <>{children}</>,
}));
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ user: signedIn }),
  useOptionalAuth: () => ({ user: signedIn }),
}));
vi.mock("@/modules/ModuleProvider", () => ({
  useModules: () => ({
    loaded: true,
    modules: [{ id: "governance", lifecycle: "members" }],
  }),
  useModule: () => ({ id: "governance", lifecycle: "members" }),
}));
vi.mock("@/components/modules/ModuleGate", () => ({
  default: () => <p>Module gate</p>,
  SignInDoors: ({ next }: { next?: string }) => (
    <a href={`/login?next=${next}`}>Sign in</a>
  ),
}));
vi.mock("@/components/natural/useReducedMotion", () => ({
  useReducedMotion: () => true,
  prefersReducedMotion: () => true,
}));
vi.mock("@/lib/gameApi", async orig => ({
  ...(await orig<typeof import("@/lib/gameApi")>()),
  useSeason: () => season,
}));

import SeasonPlans from "./VillagePlans";
import MySeason from "./YourPlan";
import SeasonPlanSection from "@/components/profile/SeasonPlanSection";
import SeasonBanner from "@/components/SeasonBanner";

const card = (over: Record<string, unknown>) => ({
  userId: "u-x",
  name: "Someone",
  handle: null,
  filed: false,
  filedOn: null,
  changedSinceFiling: false,
  seats: [],
  handingBack: [],
  applications: [],
  waiting: false,
  aim: null,
  servesGoal: null,
  questsThisMoon: { done: 0, min: null, max: null },
  measures: [],
  ...over,
});

const VILLAGE = {
  season: {
    id: "s-next",
    name: "Season of Testing",
    startsOn: "2027-03-01",
    endsOn: "2027-06-01",
    goals: ["Plant the north orchard"],
  },
  window: {
    seasonId: "s-next",
    seasonName: "Season of Testing",
    opensOn: "2027-02-01",
    closesOn: "2027-03-31",
    state: "open",
  },
  people: [
    card({
      userId: "u-ana",
      name: "Ana Quillfeather",
      handle: "ana",
      filed: true,
      filedOn: "2027-02-10",
      seats: [{ id: "seat-host", name: "Host" }],
      applications: [
        {
          id: "sa-00000000000000a1",
          href: "/seat-applications/sa-00000000000000a1",
          status: "voting",
          statusWords: "The village is voting",
          seats: [{ id: "seat-host", name: "Host" }],
        },
      ],
      waiting: true,
      aim: "The north orchard is planted.",
      questsThisMoon: { done: 2, min: 2, max: 4 },
      measures: [{ measure: "Trees planted", target: "40 by the turn" }],
    }),
    card({ userId: "u-mo", name: "Mo Brindlecap", handle: "mo" }),
    card({
      userId: "u-zed",
      name: "Zed Lanternwick",
      filed: true,
      filedOn: "2027-02-11",
      handingBack: [{ id: "seat-kitchen", name: "Kitchen keeper" }],
    }),
  ],
  filedCount: 2,
  memberCount: 3,
  notFiled: [{ userId: "u-mo", name: "Mo Brindlecap", handle: "mo" }],
};

const MINE = {
  season: VILLAGE.season,
  window: VILLAGE.window,
  plan: null,
  filed: null,
  changedSinceFiling: false,
  heldSeats: [
    { id: "seat-host", name: "Host", termEndsOn: "2027-03-01", lapsed: false },
    { id: "seat-gate", name: "Gate keeper", termEndsOn: null, lapsed: false },
  ],
  applications: [],
  questsThisMoon: { done: 1 },
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

let village: () => Response;
let mine: () => Response;
const asked: Array<{ method: string; url: string; body?: string }> = [];

beforeEach(() => {
  signedIn = { id: "u-ana" };
  season = null;
  asked.length = 0;
  village = () => json(VILLAGE);
  mine = () => json(MINE);
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: { method?: string; body?: string }) => {
      const method = init?.method ?? "GET";
      asked.push({ method, url, body: init?.body });
      if (url.startsWith("/api/season-plans/mine/file"))
        return json({ ...MINE, filed: { version: 1, filedOn: "2027-02-15" } });
      if (url.startsWith("/api/season-plans/mine"))
        return method === "PUT"
          ? json({
              ...MINE,
              plan: {
                version: 1,
                aim: "x",
                servesGoal: null,
                commitments: {},
                handingBack: ["seat-gate"],
                savedOn: "2027-02-15",
              },
            })
          : mine();
      if (url.startsWith("/api/season-plans")) return village();
      return json({});
    })
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("who reads the village's season", () => {
  it("a guest answered 401 reads the members line and no plan", async () => {
    signedIn = { id: "u-guest" };
    village = () =>
      json(
        {
          error: "auth_required",
          message: "Members read the village's season plans.",
        },
        401
      );
    render(<SeasonPlans />);
    expect(
      await screen.findByText("Members read the village's season plans.")
    ).toBeTruthy();
    expect(screen.queryByText("Ana Quillfeather")).toBeNull();
  });
});

describe("the village page", () => {
  it("draws every card in the server's order, the count, and who has not filed, by name", async () => {
    render(<SeasonPlans />);
    expect(await screen.findByText("2 of 3 have filed")).toBeTruthy();
    const names = screen
      .getAllByRole("heading", { level: 3 })
      .map(h => h.textContent)
      .filter(n => n !== "Not filed yet");
    expect(names).toEqual([
      "Ana Quillfeather",
      "Mo Brindlecap",
      "Zed Lanternwick",
    ]);
    const notFiled = screen.getByRole("heading", {
      name: "Not filed yet",
    }).parentElement!;
    expect(notFiled.textContent).toContain("Mo Brindlecap");
    expect(
      screen
        .getByRole("link", { name: "Host: The village is voting" })
        .getAttribute("href")
    ).toBe("/seat-applications/sa-00000000000000a1");
    expect(
      screen.getByRole("img", { name: "2 of 4 quests done this moon" })
    ).toBeTruthy();
    expect(screen.getByText("Kitchen keeper")).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/Recorded here|XTS/);
  });
});

/*
 * X-CO-6, 23 Dec 2026: Everyone's plans said "Planning runs from ... to ..." a fortnight after the window had closed,
 * while the tab beside it said it had closed. Both draw one line now, about today, from the state the server sends.
 */
describe("what the planning window means today, in both tabs", () => {
  it.each([
    ["before", "Planning opens on 1 February 2027."],
    ["open", "Planning is open until 31 March 2027."],
    ["closed", "Planning closed on 31 March 2027. You can still file."],
  ] as const)("%s", async (state, line) => {
    const window = { ...VILLAGE.window, state };
    village = () => json({ ...VILLAGE, window });
    mine = () => json({ ...MINE, window });
    render(<SeasonPlans />);
    expect(await screen.findByText(line)).toBeTruthy();
    cleanup();
    render(<MySeason />);
    expect(await screen.findByText(line)).toBeTruthy();
  });

  it("says that a proposal sent counts, and calls nobody who has sent one unfiled, in both tabs", async () => {
    const sent = "Your proposal is sent, and your season counts as filed with it.";
    mine = () => json({ ...MINE, sent: true });
    render(<MySeason />);
    expect(await screen.findByText(sent)).toBeTruthy();
    expect(screen.queryByText("Not filed yet.")).toBeNull();
    cleanup();
    village = () => json({ ...VILLAGE, people: VILLAGE.people.map(p => (p.userId === "u-mo" ? { ...p, sent: true } : p)), notFiled: [] });
    render(<SeasonPlans />);
    expect(await screen.findByText("Proposal sent")).toBeTruthy();
    expect(screen.getByText("Everyone has filed.")).toBeTruthy();
    cleanup();
    // CONTROL: with nothing sent, it is still to file.
    mine = () => json(MINE);
    render(<MySeason />);
    expect(await screen.findByText("Not filed yet.")).toBeTruthy();
    expect(screen.queryByText(sent)).toBeNull();
  });

  it("names the season the plans are for, which is the next one once planning opens", async () => {
    render(<SeasonPlans />);
    expect(
      await screen.findByRole("heading", { level: 2, name: "Season of Testing" })
    ).toBeTruthy();
  });
});

describe("the role holders who have not proposed", () => {
  it("names each with the roles they hold, beside how many have proposed", async () => {
    village = () =>
      json({
        ...VILLAGE,
        holderCount: 2,
        proposedCount: 1,
        notProposed: [
          {
            userId: "u-zed",
            name: "Zed Lanternwick",
            handle: "zed",
            roles: ["Kitchen keeper", "Gate keeper"],
          },
        ],
      });
    render(<SeasonPlans />);
    expect(
      await screen.findByText(
        "1 of 2 role holders have proposed for this season"
      )
    ).toBeTruthy();
    const tile = screen
      .getByRole("heading", { name: "Holds a role, has not proposed yet" })
      .closest("[data-plans-proposed]")!;
    expect(tile.textContent).toContain(
      "Zed Lanternwick: Kitchen keeper, Gate keeper"
    );
    expect(
      screen.getByRole("link", { name: "Zed Lanternwick" }).getAttribute("href")
    ).toBe("/profile/zed");
  });

  it("says when every role holder has proposed, and draws nothing when nobody holds a role", async () => {
    village = () =>
      json({ ...VILLAGE, holderCount: 2, proposedCount: 2, notProposed: [] });
    render(<SeasonPlans />);
    expect(
      await screen.findByText("Every role holder has proposed.")
    ).toBeTruthy();
    cleanup();
    village = () =>
      json({ ...VILLAGE, holderCount: 0, proposedCount: 0, notProposed: [] });
    render(<SeasonPlans />);
    expect(await screen.findByText("2 of 3 have filed")).toBeTruthy();
    expect(screen.queryByText("Holds a role, has not proposed yet")).toBeNull();
  });
});

describe("where a role proposal's consent stands, under its chip", () => {
  it("draws the state and the counts while it waits, and nothing once decided", async () => {
    const waiting = {
      id: "sa-00000000000000c1",
      href: "/role-applications/sa-00000000000000c1",
      status: "awaiting-holder",
      statusWords: "Waiting on a holder",
      seats: [{ id: "seat-gate", name: "Gate keeper" }],
      consent: {
        state: "open",
        words: "",
        asked: 3,
        consented: 2,
        objected: 0,
        closesOn: "2026-12-22",
      },
    };
    village = () =>
      json({
        ...VILLAGE,
        people: [
          card({
            userId: "u-ana",
            name: "Ana Quillfeather",
            applications: [waiting],
          }),
          card({
            userId: "u-mo",
            name: "Mo Brindlecap",
            applications: [
              {
                ...waiting,
                id: "sa-00000000000000c2",
                href: "/role-applications/sa-00000000000000c2",
                status: "adopted",
                statusWords: "Accepted",
              },
            ],
          }),
        ],
      });
    render(<SeasonPlans />);
    const line = await screen.findByText(
      "Waiting on the circle. 2 of 3 consented, 0 objected"
    );
    expect(line.getAttribute("data-consent-line")).toBe("open");
    expect(document.querySelectorAll("[data-consent-line]").length).toBe(1);
  });
});

describe("your own season", () => {
  it("opens the member door on a held seat for this season, hands a seat back, and files", async () => {
    render(<MySeason />);
    const carry = await screen.findAllByRole("link", { name: "Carry on" });
    expect(carry[0].getAttribute("href")).toBe(
      "/propose?type=role_application&seat=seat-host&renew=seat-host&season=s-next"
    );
    expect(
      screen
        .getByRole("link", { name: "Make a proposal for a role" })
        .getAttribute("href")
    ).toBe("/propose?type=role_application&season=s-next");
    expect(
      screen.getByText("Planning is open until 31 March 2027.")
    ).toBeTruthy();

    fireEvent.click(screen.getAllByRole("button", { name: "Hand it back" })[1]);
    expect(
      screen.getByText("You hand this role back when the season turns.")
    ).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Your aim"), {
      target: { value: "The gate opens on time every market day." },
    });
    fireEvent.click(screen.getByRole("button", { name: "File my season" }));
    await waitFor(() =>
      expect(asked.some(a => a.url === "/api/season-plans/mine/file")).toBe(
        true
      )
    );
    const put = asked.find(a => a.method === "PUT")!;
    expect(JSON.parse(put.body!)).toMatchObject({
      aim: "The gate opens on time every market day.",
      handingBack: ["seat-gate"],
    });
    expect(
      await screen.findByText("Filed. The village can read your season.")
    ).toBeTruthy();
  });

  /*
   * 23 Dec 2026. A role is offered one "Carry on", the right one, and the page says when it takes effect. Two were drawn
   * at once for a role taken up late in a season: one more moon at the top, and the next season's beside its name.
   */
  describe('one "Carry on" for each role, and when it takes effect', () => {
    const held = (over: Record<string, unknown>) => ({
      id: "seat-host",
      name: "Host",
      termEndsOn: "2027-05-16",
      lapsed: false,
      termOver: false,
      heldThrough: null,
      ...over,
    });
    const show = async (seat: Record<string, unknown>, seasonOver: Record<string, unknown> = {}) => {
      mine = () => json({ ...MINE, season: { ...MINE.season, begun: false, ...seasonOver }, heldSeats: [held(seat)] });
      render(<MySeason />);
      return (await screen.findByText("Host")).closest("li")!;
    };
    const carryOn = () => screen.queryByRole("link", { name: "Carry on" });

    it("before the season begins: its first day, or the day it is accepted if that is later", async () => {
      await show({});
      expect(document.querySelector("[data-carry-on-line]")!.textContent).toBe(
        "Carry on opens a proposal to keep the role. Your new terms start on 1 March 2027, or the day they are accepted if that is later."
      );
      expect(carryOn()).toBeTruthy();
    });

    it("the season has begun and the role still runs: ready to be re-chosen, still held, and the day it is accepted", async () => {
      const row = await show({ lapsed: true }, { begun: true });
      expect(row.textContent).toContain("Term until 16 May 2027");
      expect(row.textContent).toContain("A new season has begun, so this role is ready to be re-chosen. You still hold it.");
      expect(row.textContent).not.toContain("ended");
      expect(document.querySelector("[data-carry-on-line]")!.textContent).toBe(
        "Carry on opens a proposal to keep the role. Your new terms start the day they are accepted."
      );
      expect(carryOn()).toBeTruthy();
    });

    it("somebody who has asked reads where that stands, and is not told to be re-chosen beside it", async () => {
      const ready = "A new season has begun, so this role is ready to be re-chosen. You still hold it.";
      const asked = async (seat: Record<string, unknown>) => {
        const sent = { id: "sa-00000000000000d1", href: "/role-applications/sa-00000000000000d1", status: "voting", statusWords: "The village is voting", seats: [{ id: "seat-host", name: "Host" }] };
        mine = () => json({ ...MINE, season: { ...MINE.season, begun: true }, heldSeats: [held({ lapsed: true, ...seat })], applications: [sent] });
        render(<MySeason />);
        return (await screen.findByText("You asked to carry on:")).closest("li")!;
      };
      const row = await asked({});
      expect(row.textContent).toContain("Host: The village is voting");
      expect(row.textContent).not.toContain(ready);
      expect(carryOn()).toBeNull();
      cleanup();
      // What the role lends is off until the village says yes, so that they still read.
      expect((await asked({ powersOff: true })).textContent).toContain(`${ready} The powers that come with it are off until it is.`);
    });

    it("a refusal is shown and can be answered: Carry on stays, and a second asking takes its place", async () => {
      const ask = (n: number, status: string, statusWords: string) => ({ id: `sa-00000000000000e${n}`, href: `/role-applications/sa-00000000000000e${n}`, status, statusWords, seats: [{ id: "seat-host", name: "Host" }] });
      const no = ask(1, "not-adopted", "Not accepted");
      const withApps = async (applications: object[], seat: Record<string, unknown> = {}) => {
        cleanup();
        mine = () => json({ ...MINE, season: { ...MINE.season, begun: true }, heldSeats: [held(seat)], applications });
        render(<MySeason />);
        return (await screen.findByRole("heading", { name: "Your roles" })).closest("section")!;
      };
      expect((await withApps([no])).textContent).toContain("You asked to carry on:Host: Not accepted");
      expect(carryOn()).toBeTruthy();
      expect(document.querySelector("[data-carry-on-line]")).toBeTruthy();
      // The list comes oldest first, and the refusal used to stand there for good.
      const second = await withApps([no, ask(2, "voting", "The village is voting")]);
      expect(second.textContent).toContain("You asked to carry on:Host: The village is voting");
      expect(second.textContent).not.toContain("Not accepted");
      expect(carryOn()).toBeNull();
      // The terms it was held on until they ended ask nothing any more; while they run, they are what it is held through.
      const through = ask(3, "adopted", "Accepted");
      expect((await withApps([through], { heldThrough: through.id })).textContent).toContain("You hold it through your application:Host: Accepted");
      expect(carryOn()).toBeNull();
      expect((await withApps([through], { heldThrough: through.id, lapsed: true, termOver: true })).textContent).not.toContain("You hold it through");
      expect(carryOn()).toBeTruthy();
    });

    it("the term is over: it says so, and it can still be carried on", async () => {
      const row = await show({ lapsed: true, termOver: true }, { begun: true });
      expect(row.textContent).toContain("Its term ended on 16 May 2027.");
      expect(row.textContent).not.toContain("Term until");
      expect(carryOn()).toBeTruthy();
    });

    it("somebody else was chosen since: no button that is refused, and somewhere to go", async () => {
      const row = await show({ lapsed: true, termOver: true, placeTaken: true }, { begun: true });
      expect(row.textContent).toContain("Somebody else was chosen for this role since your term ended.");
      expect(screen.getByRole("link", { name: "See the open roles" }).getAttribute("href")).toBe("/roles");
      expect(carryOn()).toBeNull();
      expect(document.querySelector("[data-carry-on-line]")).toBeNull();
    });

    it("a role that runs by the moon is told where its own is, and the season's is not offered beside it", async () => {
      const row = await show({ moonAsksOn: "2027-03-13" });
      expect(row.textContent).toContain("This role runs moon by moon. In its last week, from 13 March 2027, you can carry it on at the top of this page.");
      expect(carryOn()).toBeNull();
      expect(screen.queryByRole("button", { name: "Hand it back" })).toBeNull();
    });

    it("a reader who may not propose yet gets no button that ends in a refusal", async () => {
      mine = () => json({ ...MINE, mayApply: false });
      render(<MySeason />);
      await screen.findByText("Host");
      expect(carryOn()).toBeNull();
    });
  });

  it("tells a reader below the member rung that applying opens later, with no Apply link and no Propose a role (red team U5, U11)", async () => {
    mine = () => json({ ...MINE, mayApply: false });
    render(<MySeason />);
    expect(
      await screen.findByText(
        "Proposing for a role opens at the member rung. Once you reach it, you can make a proposal here."
      )
    ).toBeTruthy();
    expect(
      screen.queryByRole("link", { name: "Make a proposal for a role" })
    ).toBeNull();
    expect(screen.queryByRole("link", { name: "Propose a role" })).toBeNull();
  });

  it("says carry on only of a seat held before the application, never of one it seated (red team U9)", async () => {
    const app = {
      id: "sa-0000000000000001",
      href: "/seat-applications/sa-0000000000000001",
      status: "adopted",
      statusWords: "Adopted",
      seats: [
        { id: "seat-host", name: "Host" },
        { id: "seat-gate", name: "Gate keeper" },
      ],
    };
    mine = () =>
      json({
        ...MINE,
        heldSeats: [
          {
            id: "seat-host",
            name: "Host",
            termEndsOn: "2027-03-01",
            lapsed: false,
            heldThrough: app.id,
          },
          {
            id: "seat-gate",
            name: "Gate keeper",
            termEndsOn: null,
            lapsed: false,
            heldThrough: "sa-00000000000000ff",
          },
        ],
        applications: [app],
      });
    render(<MySeason />);
    expect(
      await screen.findByText("You hold it through your application:")
    ).toBeTruthy();
    expect(screen.getByText("You asked to carry on:")).toBeTruthy();
  });

  it("says so when there is no season to plan yet", async () => {
    mine = () =>
      json({
        season: null,
        window: null,
        plan: null,
        filed: null,
        heldSeats: [],
        applications: [],
        questsThisMoon: { done: 0 },
      });
    render(<MySeason />);
    expect(
      await screen.findByText("There is no season to plan yet.")
    ).toBeTruthy();
  });
});

describe("the plan card's frame", () => {
  it("is bare only in the list of everyone's plans, and keeps its frame on a member's profile (QA round 3)", async () => {
    render(<SeasonPlans />);
    await screen.findByText("2 of 3 have filed");
    const listed = Array.from(
      document.querySelectorAll("[data-plan-card]")
    ).map(a => a.getAttribute("data-plan-card"));
    expect(listed.length).toBeGreaterThan(0);
    expect(new Set(listed)).toEqual(new Set(["bare"]));
    cleanup();
    render(<SeasonPlanSection handle="ana" />);
    await screen.findByText("The north orchard is planted.");
    // CONTROL: the profile's card is framed, so its tiles never sit on the bare page.
    const card = document.querySelector("[data-plan-card]")!;
    expect(card.getAttribute("data-plan-card")).toBe("framed");
    expect(card.className).toContain("bg-card");
  });
});

describe("the profile section", () => {
  it("draws another member's filed plan, and nothing at all on a 401", async () => {
    render(<SeasonPlanSection handle="ana" />);
    expect(
      await screen.findByText("The north orchard is planted.")
    ).toBeTruthy();
    cleanup();
    village = () => json({ error: "auth_required" }, 401);
    const { container } = render(<SeasonPlanSection handle="ana" />);
    await waitFor(() =>
      expect(asked.filter(a => a.url.includes("handle=ana")).length).toBe(2)
    );
    expect(container.textContent).toBe("");
  });

  it("on your own profile, says where your season stands and opens it", async () => {
    render(<SeasonPlanSection />);
    expect(
      await screen.findByText(
        /Not filed yet\. Planning is open until 31 March 2027\./
      )
    ).toBeTruthy();
    expect(
      screen
        .getByRole("link", { name: "Plan your season" })
        .getAttribute("href")
    ).toBe("/season#plan");
  });
});

describe("the banner", () => {
  const base = {
    current: {
      id: "s-now",
      name: "Season Now",
      theme: "",
      focus: "",
      startsOn: "2026-12-01",
      endsOn: "2027-03-01",
      goals: [],
    },
    upcoming: null,
    needsNextSeason: false,
    daysLeft: 14,
    daysUntilStart: 0,
    timezone: "UTC",
    cadence: "custom",
    today: "2027-02-15",
  };

  it("says Plan your season to a member while the window is open", () => {
    season = { ...base, planWindow: VILLAGE.window };
    render(<SeasonBanner />);
    expect(
      screen
        .getByRole("link", { name: "Plan your season" })
        .getAttribute("href")
    ).toBe("/season#plan");
    expect(document.body.textContent).toContain("Open until 31 March 2027.");
  });

  it("CONTROL: says nothing of it to a visitor, or once the window has closed", () => {
    signedIn = null;
    season = { ...base, planWindow: VILLAGE.window };
    render(<SeasonBanner />);
    expect(screen.queryByRole("link", { name: "Plan your season" })).toBeNull();
    cleanup();
    signedIn = { id: "u-ana" };
    season = { ...base, planWindow: { ...VILLAGE.window, state: "closed" } };
    render(<SeasonBanner />);
    expect(screen.queryByRole("link", { name: "Plan your season" })).toBeNull();
  });

  it("gives the end-of-season governance reminder to a member, and never to a visitor", () => {
    signedIn = { id: "u-ana" };
    season = { ...base, planWindow: null };
    render(<SeasonBanner />);
    expect(document.body.textContent).toContain(
      "run the end-of-season governance"
    );
    cleanup();
    signedIn = null;
    render(<SeasonBanner />);
    expect(document.body.textContent).toContain("Season Now");
    expect(document.body.textContent).not.toContain("end-of-season governance");
  });
});
