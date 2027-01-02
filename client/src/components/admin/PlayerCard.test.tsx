// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { i18n } from "@lingui/core";
import type { PathLadder } from "@shared/pathLadders";
import {
  NO_FILTER,
  PlayerCard,
  PlayersFilters,
  filterPlayers,
  howReached,
  ladderLabel,
  type Player,
  type PlayerDetail,
} from "./PlayerCard";
import PlayersKey from "./PlayersKey";

const STAGES = [
  { id: "guest", name: "Guest", rule: { type: "account" } },
  { id: "member", name: "Member", rule: { type: "membership" } },
  { id: "co-creator", name: "Co-Creator", rule: { type: "granted" } },
  { id: "role-holder", name: "Role Holder", rule: { type: "role" } },
];

const PATHS = [
  { id: "steward", label: "Village Steward" },
  { id: "resident", label: "Resident" },
  { id: "investor", label: "Investor" },
];

const PLAYER: Player = {
  id: "u1",
  name: "Noor",
  email: "noor@example.org",
  handle: "noor",
  role: "member",
  paths: ["steward"],
  joinedAt: "2026-10-26T00:00:00Z",
  balance: 0,
  stageGranted: "role-holder",
  stageComputed: "role-holder",
};

const rung = (id: string, name: string, lit: boolean, fell = false) => ({
  id,
  name,
  meaning: `${name} meaning.`,
  column: "x",
  lit,
  fell,
  note: null,
  moon: null,
});

const STEWARD: PathLadder = {
  pathId: "steward",
  rungs: [rung("seated", "Seated", true), rung("mandate", "Mandate current", true), rung("speaks", "Speaks for its circle", false)],
  position: 2,
  empty: null,
};

const DETAIL: PlayerDetail = {
  ladders: [STEWARD],
  holdings: [
    { slug: "gratitude", name: "Gratitude", balance: 1, decimals: 0 },
    { slug: "credits", name: "Village Credits", balance: 150, decimals: 2 },
  ],
  stageSet: { at: "2026-10-26T12:00:00Z", by: "Rye" },
};

// howReached and ladderLabel draw words through i18n._, which needs an active locale (English is the source).
i18n.load("en", {});
i18n.activate("en");

afterEach(cleanup);

describe("howReached", () => {
  it("names the grant when the grant is where they stand", () => {
    expect(howReached(STAGES, PLAYER)).toBe("Granted: Role Holder and every stage below it.");
  });
  it("says their acts carried them when they stand above the grant", () => {
    expect(howReached(STAGES, { stageGranted: "member", stageComputed: "role-holder" })).toBe(
      "Their own acts lifted them past the Member grant.",
    );
  });
  it("says their acts carried them when there is no grant", () => {
    expect(howReached(STAGES, { stageGranted: null, stageComputed: "member" })).toBe("Reached by their own acts.");
  });
});

describe("ladderLabel", () => {
  it("names the ladder after the rung the paths lead to, and falls back on a fork without it", () => {
    expect(ladderLabel(STAGES)).toBe("Co-Creator path");
    expect(ladderLabel([{ id: "guest", name: "Guest" }])).toBe("Village path");
    // The village's own name for its ladder (Admin, Paths & Stages) wins once it is served.
    expect(ladderLabel(STAGES, "The Spiral")).toBe("The Spiral");
    expect(ladderLabel(STAGES, "  ")).toBe("Co-Creator path");
  });
});

describe("PlayerCard", () => {
  const card = (over: Partial<Parameters<typeof PlayerCard>[0]> = {}) =>
    render(
      <PlayerCard
        player={PLAYER}
        detail={DETAIL}
        stages={STAGES}
        paths={PATHS}
        canSetAccess
        gameStarted={false}
        picked={false}
        onPick={() => {}}
        onAccess={() => {}}
        onStage={() => {}}
        onSignOut={() => {}}
        onDelete={() => {}}
        {...over}
      />,
    );

  it("labels access and the stage separately, each with what it means", () => {
    card();
    expect(screen.getByRole("region", { name: "Access" })).toHaveTextContent("Plays the village. No admin panel.");
    const stage = screen.getByRole("region", { name: "Co-Creator path" });
    expect(stage).toHaveTextContent("Now at");
    expect(stage).toHaveTextContent("Role Holder");
    expect(stage).toHaveTextContent("Stage last set by Rye on");
  });

  it("says which power group they hold below its stage floor, directly or through a seat, as a read with no act", () => {
    card({
      player: {
        ...PLAYER,
        stageComputed: "guest",
        belowFloor: [
          { roleId: "treasury", roleName: "Treasury", minStage: "co-creator", stage: "guest", viaOrgRoleId: null },
          { roleId: "keepers", roleName: "Keepers", minStage: "member", stage: "guest", viaOrgRoleId: "seat-keeper" },
        ],
      },
    });
    const stage = screen.getByRole("region", { name: "Co-Creator path" });
    expect(stage).toHaveTextContent("Holds Treasury below the Co-Creator stage it asks for. Nothing changes by itself");
    expect(stage).toHaveTextContent("Holds Keepers through an org chart role, below the Member stage it asks for.");
    expect(stage.querySelectorAll("[data-below-floor]")).toHaveLength(2);
  });

  it("control: a card with nobody below a floor says nothing about floors", () => {
    card();
    expect(document.querySelector("[data-below-floor]")).toBeNull();
    expect(screen.getByRole("region", { name: "Co-Creator path" })).not.toHaveTextContent("stage it asks for");
  });

  it("shows where they stand on each path they walk, rung by rung", () => {
    card({ player: { ...PLAYER, paths: ["steward", "investor"] } });
    const paths = screen.getByRole("region", { name: "Paths they walk" });
    // The highest lit rung is where they stand.
    expect(paths).toHaveTextContent("Village Steward");
    expect(paths).toHaveTextContent("Mandate current");
    const steps = within(paths).getByRole("list", { name: "Village Steward steps" });
    expect(steps).toHaveTextContent("Seated, holds now");
    expect(steps).toHaveTextContent("Speaks for its circle, not yet");
    // A chosen path with no ladder served says so, and is not drawn as empty steps.
    expect(paths).toHaveTextContent("Investor");
    expect(paths).toHaveTextContent("This path has no steps tracked yet.");
  });

  it("says Not started on a path whose ladder has nothing lit", () => {
    const dark = { ...STEWARD, rungs: STEWARD.rungs.map((r) => ({ ...r, lit: false })), position: 0 };
    card({ detail: { ...DETAIL, ladders: [dark] } });
    expect(screen.getByRole("region", { name: "Paths they walk" })).toHaveTextContent("Not started");
  });

  it("formats each token at its own scale", () => {
    card();
    expect(screen.getByText("Gratitude").parentElement).toHaveTextContent("1 Gratitude");
    expect(screen.getByText("Village Credits").parentElement).toHaveTextContent("1.5 Village Credits");
  });

  it("says when they hold nothing, and when the detail is still loading", () => {
    card({ detail: { ...DETAIL, holdings: [] } });
    expect(screen.getByText("Holds no tokens yet")).toBeInTheDocument();
    cleanup();
    card({ detail: undefined });
    expect(screen.getAllByText("Loading...").length).toBeGreaterThan(0);
  });

  it("offers no new founder after launch, and keeps it on a founder's own card", () => {
    card({ gameStarted: true });
    expect(screen.queryByRole("option", { name: "Founder" })).toBeNull();
    cleanup();
    card({ gameStarted: true, player: { ...PLAYER, role: "founder" } });
    expect(screen.getByLabelText("Access for Noor")).toHaveValue("founder");
  });

  it("offers Founder to a founder while the launch vote is still ahead, even once issuance has begun (Rye, 2026-11-28)", () => {
    // A village that was issuing before the vote existed: the Game reads started, and the vote has not carried.
    card({ gameStarted: true, canGiveFounder: true });
    expect(screen.getByRole("option", { name: "Founder" })).toBeInTheDocument();
    cleanup();
    // An admin who is not a founder sets access in that village and is not offered the founder role to give.
    card({ gameStarted: true, canGiveFounder: false });
    expect(screen.queryByRole("option", { name: "Founder" })).toBeNull();
    cleanup();
    // Before issuance nothing changed: whoever may set access is a founder, and is offered it.
    card({ gameStarted: false });
    expect(screen.getByRole("option", { name: "Founder" })).toBeInTheDocument();
  });

  it("shows access as a pill when the viewer may not change it", () => {
    card({ canSetAccess: false });
    expect(screen.queryByLabelText("Access for Noor")).toBeNull();
    expect(screen.getByRole("region", { name: "Access" })).toHaveTextContent("Member");
  });

  it("sends the access change and the account actions", () => {
    const onAccess = vi.fn();
    const onDelete = vi.fn();
    card({ onAccess, onDelete });
    fireEvent.change(screen.getByLabelText("Access for Noor"), { target: { value: "admin" } });
    expect(onAccess).toHaveBeenCalledWith("admin");
    fireEvent.click(screen.getByRole("button", { name: "Delete account" }));
    expect(onDelete).toHaveBeenCalled();
  });
});

describe("filterPlayers", () => {
  const ROSTER: Player[] = [
    PLAYER,
    { ...PLAYER, id: "u2", name: "Rick", handle: "rick", email: "rick@example.org", role: "founder", paths: [], stageComputed: "member" },
    { ...PLAYER, id: "u3", name: "Ada", handle: null, email: "ada@village.test", role: "admin", paths: ["resident"], stageComputed: "guest" },
  ];
  const names = (f: Partial<typeof NO_FILTER>) => filterPlayers(ROSTER, { ...NO_FILTER, ...f }).map((p) => p.name);

  it("matches name, handle and email, ignoring case", () => {
    expect(names({ text: "RICK" })).toEqual(["Rick"]);
    expect(names({ text: "village.test" })).toEqual(["Ada"]);
    expect(names({})).toEqual(["Noor", "Rick", "Ada"]);
  });

  it("filters by access, stage and path, and by having chosen no path", () => {
    expect(names({ access: "founder" })).toEqual(["Rick"]);
    expect(names({ stage: "role-holder" })).toEqual(["Noor"]);
    expect(names({ path: "resident" })).toEqual(["Ada"]);
    expect(names({ path: "none" })).toEqual(["Rick"]);
    expect(names({ access: "member", path: "resident" })).toEqual([]);
  });

  it("the filter bar counts what it shows and clears back to everyone", () => {
    const onChange = vi.fn();
    render(<PlayersFilters value={{ ...NO_FILTER, text: "x" }} onChange={onChange} stages={STAGES} paths={PATHS} shown={1} total={3} />);
    expect(screen.getByText("1 of 3 players")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    expect(onChange).toHaveBeenCalledWith(NO_FILTER);
  });
});

describe("a person's row, closed", () => {
  const row = (over: Partial<Player>) => {
    render(<PlayerCard player={{ ...PLAYER, ...over }} stages={STAGES} paths={PATHS} canSetAccess gameStarted picked={false} onPick={vi.fn()} onAccess={vi.fn()} onStage={vi.fn()} onSignOut={vi.fn()} onDelete={vi.fn()} open={false} />);
    return screen.getByRole("button");
  };

  it("says who and their stage, and keeps the email, the access and every act behind it", () => {
    const text = row({ role: "member", belowFloor: [] }).textContent!;
    expect(text).toContain("Noor");
    expect(text).toContain("Role Holder");
    expect(text).not.toContain("Needs a look");
    expect(document.body.textContent).not.toContain(PLAYER.email);
    expect(screen.queryByRole("combobox")).toBeNull();
    expect(screen.queryByText("Delete account")).toBeNull();
  });

  it("marks an admin, and a person below the stage their power group asks for", () => {
    const text = row({ role: "admin", belowFloor: [{ roleId: "g", roleName: "Keys", minStage: "co-creator", stage: "guest", viaOrgRoleId: null }] }).textContent!;
    expect(text).toContain("Admin");
    expect(text).toContain("Needs a look");
  });
});

describe("PlayersKey", () => {
  it("counts each access level and says who sets access before launch", () => {
    render(<PlayersKey players={[PLAYER, { ...PLAYER, id: "u2", role: "founder" }]} stages={STAGES} gameStarted={false} />);
    expect(screen.getByText("Member · 1")).toBeInTheDocument();
    expect(screen.getByText("Founder · 1")).toBeInTheDocument();
    expect(screen.getByText(/only a founder can change access/)).toBeInTheDocument();
  });

  it("says a founder can still give the Founder access while the launch vote is still ahead", () => {
    render(<PlayersKey players={[PLAYER]} stages={STAGES} gameStarted founderRoleOpen />);
    expect(screen.getByText(/A founder can still give the Founder access, until the village's launch vote has carried/)).toBeInTheDocument();
    cleanup();
    // Once it has carried, the sentence it always had.
    render(<PlayersKey players={[PLAYER]} stages={STAGES} gameStarted founderRoleOpen={false} />);
    expect(screen.getByText(/nobody new can be made a founder/)).toBeInTheDocument();
  });

  it("outlines only the stages an admin grants, so Role Holder is no longer one", () => {
    render(<PlayersKey players={[PLAYER]} stages={STAGES} gameStarted={false} />);
    expect(screen.getByText("Co-Creator").className).toContain("border-notice/60");
    expect(screen.getByText("Role Holder").className).not.toContain("border-notice/60");
  });
});
