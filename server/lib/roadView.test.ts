/**
 * THE REQUIREMENT VIEW, held to the four sources it is made of.
 *
 * The fixtures are the real lists: every launch row the platform ships, the
 * setup game's own map built by its own function, and every module with its
 * needs. Only the states are invented. So a row, a seed or a need added
 * tomorrow walks through these tests without anybody adding it here.
 */
import { measureSetup } from "../../shared/setupMeasure";
import { describe, expect, it } from "vitest";
import { LAUNCH_REQUIREMENTS } from "../../shared/launchRequirements";
import { MODULES } from "../../shared/modules";
import { ROAD_STONE_IDS, ROAD_WIZARD_STEPS, type RoadStoneId } from "../../shared/roadStones";
import type { LaunchItemStatus } from "./launch";
import type { PreflightCondition } from "./launchPreflight";
import { roadItems, roadView, type RoadViewInput } from "./roadView";
import { setupGameMap, type HandleReader } from "../routes/setupGame";

/** The four rows the plan names as standing between one village and its vote. */
const FOUR = ["gps-written", "closing-policy-named", "issuance-cap", "backups-drilled"];

function rows(open: readonly string[], extra: Partial<Record<string, Partial<LaunchItemStatus>>> = {}): LaunchItemStatus[] {
  return LAUNCH_REQUIREMENTS.map((r) => ({ ...r, state: open.includes(r.id) ? ("missing" as const) : ("ok" as const), detail: "", ...(extra[r.id] ?? {}) }));
}

const nothingPlanted: HandleReader = { secret: () => ({ configured: false, source: "none", last4: null }), env: () => false };
const allPlanted: HandleReader = { secret: () => ({ configured: true, source: "admin", last4: "abcd" }), env: () => true };

/** Every module on, or only the ones named. */
const lifecycle = (on: readonly string[] | "all") => (id: string) => (on === "all" || on.includes(id) ? "members" : "off");

function condition(id: PreflightCondition["id"], met: boolean, blocks: boolean): PreflightCondition {
  return { id, title: `the ${id} condition`, met, blocks, proof: `${id} proof`, brief: `${id} brief`, fixAt: met ? null : "/admin?tab=players" };
}

/** The pre-flight card of a village with nothing in the way but its open rows. */
function card(over: Partial<Record<PreflightCondition["id"], boolean>> = {}): RoadViewInput["preflight"] {
  const met = (id: PreflightCondition["id"]) => over[id] ?? true;
  const conditions = [
    condition("door", met("door"), true),
    condition("stones", met("stones"), true),
    condition("governance", met("governance"), true),
    condition("roll", met("roll"), true),
    condition("stewards", met("stewards"), false),
    condition("season", met("season"), false),
    condition("handover", met("handover"), false),
  ];
  return { canOpen: conditions.every((c) => !c.blocks || c.met), conditions };
}

function input(over: Partial<RoadViewInput> & { open?: readonly string[]; on?: readonly string[] | "all"; reader?: HandleReader } = {}): RoadViewInput {
  const on = over.on ?? "all";
  return {
    facts: { claimed: true, voteCarried: false, checklistFrozen: false, voteOpen: false },
    rows: rows(over.open ?? []),
    map: setupGameMap("", "before-launch", over.reader ?? allPlanted, lifecycle(on)),
    modules: MODULES.map((m) => ({ id: m.id, name: m.name, lifecycle: lifecycle(on)(m.id), setupNeeds: m.setupNeeds })),
    preflight: card({ stones: (over.open ?? []).length === 0 }),
    ...over,
  };
}

const stateOf = (view: ReturnType<typeof roadView>) => Object.fromEntries(view.stones.map((s) => [s.id, s.state])) as Record<RoadStoneId, string>;

describe("the road as one list", () => {
  it("has the fourteen stones, in order, numbered from one", () => {
    const view = roadView(input());
    expect(view.stones.map((s) => s.id)).toEqual([...ROAD_STONE_IDS]);
    expect(view.stones.map((s) => s.n)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14]);
    expect(view.total).toBe(14);
  });

  it("EVERY ITEM OF THE FOUR SOURCES IS ON EXACTLY ONE STONE, and none is placed by the fallback", () => {
    const view = roadView(input());
    const all = view.stones.flatMap((s) => s.items.map((it) => ({ ...it, on: s.id })));
    // Each item is on the stone it says it is on, once.
    for (const it of all) expect(it.stone, `${it.source}:${it.id}`).toBe(it.on);
    const keys = all.map((it) => `${it.source}:${it.id}`);
    expect(new Set(keys).size).toBe(keys.length);
    expect(all.filter((it) => it.placed === "fallback").map((it) => `${it.source}:${it.id}`)).toEqual([]);

    // The four sources, counted against their own lists.
    const of = (source: string) => all.filter((it) => it.source === source);
    expect(of("launch").map((it) => it.id).sort()).toEqual(LAUNCH_REQUIREMENTS.map((r) => r.id).sort());
    // Every wizard step is on the road once: as its own item, or riding on the launch row that asks the same thing.
    expect([...of("wizard").map((it) => it.id), ...all.filter((it) => it.wizard).map((it) => it.wizard!)].sort()).toEqual([...ROAD_WIZARD_STEPS].sort());
    const everySeed = new Set(input().map.layers.flatMap((l) => l.seeds).concat(input().map.modules.flatMap((m) => m.seeds)));
    expect(of("seed").map((it) => it.id).sort()).toEqual(Array.from(everySeed).sort());
    const everyNeed = MODULES.flatMap((m) => (m.setupNeeds ?? []).map((n) => `${m.id}/${n.id}`));
    expect(of("need").map((it) => it.id).sort()).toEqual([...everyNeed].sort());
  });

  it("a row no table has heard of is still on the road, and says how it got there", () => {
    const strange: LaunchItemStatus = { ...LAUNCH_REQUIREMENTS[0], id: "a-forks-own-row", group: "governance", state: "missing", detail: "" };
    const base = input();
    const view = roadView({ ...base, rows: [...base.rows, strange] });
    const item = view.stones.find((s) => s.id === "agreements")!.items.find((it) => it.id === "a-forks-own-row");
    expect(item?.placed).toBe("fallback");
  });
});

describe("what holds the vote back", () => {
  it("keeps the honour stone open until somebody answers it, and never holds the vote for it", () => {
    const at = (honour: RoadViewInput["honour"]) => roadView(input({ honour }));
    const unanswered = at({ lines: 0, none: false });
    expect(stateOf(unanswered).honour).not.toBe("walked");
    expect(unanswered.blocking).toBe(at(undefined).blocking);
    expect(unanswered.stones.find((s) => s.id === "honour")!.blocking).toBe(0);
    expect(stateOf(at({ lines: 2, none: false })).honour).toBe("walked");
    expect(stateOf(at({ lines: 0, none: true })).honour).toBe("walked");
  });

  it("says on the honour stone what is true before the vote, while it is open and once it has carried", () => {
    const said = (lines: number, facts: Partial<RoadViewInput["facts"]> = {}, lang: "en" | "es" = "en") => {
      const base = input({ honour: { lines, none: false } });
      return roadView({ ...base, facts: { ...base.facts, ...facts } }, lang).stones.find((s) => s.id === "honour")!.conditions[0];
    };
    expect(said(20).proof).toBe("20 lines are on the list. The launch vote carries the list, and nothing moves until it does.");
    expect(said(20, { voteOpen: true }).proof).toBe("The launch vote is open with the list as it stands. Nothing on it can change until the vote ends.");
    // Once it has carried, "nothing moves until it does" would be untrue, and so would "the vote can open without it".
    expect(said(20, { voteCarried: true })).toMatchObject({ met: true, proof: "The launch vote carried the list, with 20 lines on it. It cannot change any more." });
    expect(said(0, { voteCarried: true })).toMatchObject({ met: true, brief: "The launch vote carried no list." });
    expect(said(1, { voteCarried: true }, "es").proof).toBe("La votación de lanzamiento llevó la lista, con una línea. Ya no puede cambiar.");
  });

  it("THE FOUR OPEN ROWS: four stones not walked, the first of them current, and the vote ahead", () => {
    const view = roadView(input({ open: FOUR }));
    expect(stateOf(view)).toEqual({
      host: "current",
      claim: "walked",
      name: "walked",
      purpose: "ahead",
      modules: "walked",
      agreements: "ahead",
      people: "walked",
      seating: "walked",
      connect: "walked",
      money: "ahead",
      honour: "walked",
      rehearse: "walked",
      handover: "walked",
      vote: "ahead",
    });
    expect(view.current).toBe("host");
    expect(view.walked).toBe(9);
    expect(view.blocking).toBe(4);
    for (const id of ["host", "purpose", "agreements", "money"]) expect(view.stones.find((s) => s.id === id)!.blocking, id).toBe(1);
    expect(view.vote).toEqual({ carried: false, open: false, canOpen: false });
  });

  it("with nothing open, thirteen are walked and the vote is the stone to stand on", () => {
    const view = roadView(input());
    expect(view.walked).toBe(13);
    expect(view.current).toBe("vote");
    expect(view.blocking).toBe(0);
    expect(view.vote.canOpen).toBe(true);
  });

  it("THE ROAD'S TOTAL IS THE LAUNCH PAGE'S: blocking rows, less the ones the vote carries, plus the stone facts that block", () => {
    // Every row open at once, the roll short, nobody claimed.
    const everything = LAUNCH_REQUIREMENTS.map((r) => r.id);
    const base = input({ open: everything });
    const view = roadView({ ...base, facts: { ...base.facts, claimed: false }, preflight: card({ stones: false, roll: false, stewards: false, season: false, handover: false }) });
    const blockingRows = LAUNCH_REQUIREMENTS.filter((r) => r.severity === "blocking").length;
    const carriedByVote = LAUNCH_REQUIREMENTS.filter((r) => r.severity === "blocking" && r.carriedByVote === true).length;
    expect(carriedByVote).toBeGreaterThan(0);
    expect(view.rows).toEqual({ blockingOpen: blockingRows, recommendedOpen: LAUNCH_REQUIREMENTS.filter((r) => r.severity === "recommended").length, carriedByVote });
    // + 1 for the roll, + 1 for the claim. The three conditions that only cost something add nothing.
    expect(view.blocking).toBe(blockingRows - carriedByVote + 2);
    expect(view.recommended).toBe(view.rows.recommendedOpen);
    // Each stone's number is its own items and conditions, so the stones add up to the road.
    expect(view.stones.reduce((n, s) => n + s.blocking, 0)).toBe(view.blocking);
    expect(view.current).toBe("host");
  });

  it("a blocking row only the host can set is CARRIED by the vote: it shows, and it does not hold the stone", () => {
    const view = roadView(input({ open: ["site-address", "village-secrets-key"] }));
    const host = view.stones.find((s) => s.id === "host")!;
    expect(host.items.filter((it) => it.state === "carried").map((it) => it.id).sort()).toEqual(["site-address", "village-secrets-key"]);
    expect(host.blocking).toBe(0);
    expect(host.state).toBe("walked");
    expect(view.rows.carriedByVote).toBe(2);
  });

  it("a founder who declined the issuance cap has answered: the row reads declined and the stone is walked", () => {
    const base = input();
    const view = roadView({ ...base, rows: rows([], { "issuance-cap": { declinedBy: "u-1", declinedAt: "2026-11-28T00:00:00.000Z" } }) });
    const money = view.stones.find((s) => s.id === "money")!;
    expect(money.items.find((it) => it.id === "issuance-cap")?.state).toBe("declined");
    expect(money.state).toBe("walked");
  });

  it("a partly done row reads partly, and still holds its stone when it blocks", () => {
    const base = input();
    const view = roadView({ ...base, rows: rows([], { "exit-policy-terms": { state: "partial" } }) });
    const stone = view.stones.find((s) => s.id === "agreements")!;
    expect(stone.items.find((it) => it.id === "exit-policy-terms")?.state).toBe("partly");
    expect(stone.blocking).toBe(1);
  });

  it("A SHORT ROLL holds Bring your first people, with the card's own proof and the page that fixes it", () => {
    const view = roadView({ ...input(), preflight: card({ roll: false }) });
    const people = view.stones.find((s) => s.id === "people")!;
    expect(people.blocking).toBe(1);
    expect(people.state).toBe("current");
    expect(people.conditions).toEqual([{ id: "roll", title: "the roll condition", met: false, blocks: true, proof: "roll proof", brief: "roll brief", fixAt: "/admin?tab=players" }]);
  });

  it("the three conditions that only cost something sit on their stones and never hold one", () => {
    const view = roadView({ ...input(), preflight: card({ stewards: false, season: false, handover: false }) });
    expect(view.stones.find((s) => s.id === "handover")!.conditions.map((c) => c.id)).toEqual(["stewards", "handover"]);
    expect(view.stones.find((s) => s.id === "modules")!.conditions.map((c) => c.id)).toEqual(["season"]);
    expect(view.blocking).toBe(0);
    expect(view.walked).toBe(13);
    // The card's own three (the door, the stones, governance) are the vote's and are on no other stone.
    expect(view.stones.flatMap((s) => s.conditions.map((c) => c.id)).sort()).toEqual(["claimed", "handover", "roll", "season", "stewards"]);
  });

  it("a village nobody has claimed stands on Claim, and is sent to the claim page", () => {
    const base = input();
    const view = roadView({ ...base, facts: { ...base.facts, claimed: false } });
    const claim = view.stones.find((s) => s.id === "claim")!;
    expect(claim.state).toBe("current");
    expect(claim.conditions[0]).toMatchObject({ id: "claimed", met: false, blocks: true, fixAt: "/claim", brief: "Not claimed yet." });
    expect(roadView({ ...base, facts: { ...base.facts, claimed: false } }, "es").stones.find((s) => s.id === "claim")!.conditions[0].brief).toBe("Sin reclamar todavía.");
  });

  it("ONCE THE VOTE HAS CARRIED every stone is walked, whatever a row still reads", () => {
    const base = input({ open: FOUR });
    const view = roadView({ ...base, facts: { claimed: true, voteCarried: true, checklistFrozen: true, voteOpen: false }, preflight: card({ door: false, stones: false, roll: false }) });
    expect(view.walked).toBe(14);
    expect(view.current).toBeNull();
    expect(view.blocking).toBe(0);
    expect(view.frozen).toBe(true);
    expect(view.vote.carried).toBe(true);
    // The rows are a record, and the record still says which were open.
    expect(view.rows.blockingOpen).toBe(4);
  });
});

describe("seeds, needs and the wizard's steps", () => {
  it("a seed follows its launch row: alive only when the row is ok and the check is a live one", () => {
    const items = roadItems(input({ open: ["resend-key"], reader: allPlanted }));
    const seed = (id: string) => items.find((it) => it.source === "seed" && it.id === id)!;
    // Its row is open, so the seed is open however its handles read.
    expect(seed("resend-api-key")).toMatchObject({ state: "open", row: "resend-key", stone: "connect", placed: "row" });
    // A row that is ok proves the seed only as far as its own check goes.
    expect(["done", "planted"]).toContain(seed("auth-token-secret").state);
    // A seed with no row reads by its handles.
    expect(seed("database-url")).toMatchObject({ state: "planted", stone: "host", placed: "table" });
    expect(roadItems(input({ reader: nothingPlanted })).find((it) => it.id === "database-url")?.state).toBe("open");
    // A seed never holds the vote back. Its row does.
    expect(items.filter((it) => it.source === "seed" && it.blocks)).toEqual([]);
  });

  it("a seed with no handle this server can read says so", () => {
    const items = roadItems(input({ reader: nothingPlanted }));
    expect(items.find((it) => it.source === "seed" && it.id === "resend-account")?.state).toBe("unknown");
  });

  it("a module that is off brings neither its seeds nor its needs, and a seed two places list is here once", () => {
    const off = roadItems(input({ on: [] }));
    expect(off.filter((it) => it.source === "need")).toEqual([]);
    expect(off.filter((it) => it.source === "seed" && it.module)).toEqual([]);
    // The platform's own layers are always here.
    expect(off.some((it) => it.source === "seed" && it.id === "database-url")).toBe(true);

    const on = roadItems(input({ on: ["comms"] }));
    expect(on.filter((it) => it.source === "need").map((it) => it.id).sort()).toEqual(["comms/consent-words", "comms/postal-address", "comms/sender", "comms/test-email", "comms/who-runs-comms"]);
    // The secrets key is in the soil and in the comms guild: once, as the platform's.
    const key = on.filter((it) => it.source === "seed" && it.id === "village-secrets-key");
    expect(key.length).toBe(1);
    expect(key[0].module).toBeUndefined();
  });

  it("a module need has no check anywhere, so it reads unknown and never blocks", () => {
    const needs = roadItems(input()).filter((it) => it.source === "need");
    expect(needs.length).toBeGreaterThan(20);
    expect(new Set(needs.map((n) => n.state))).toEqual(new Set(["unknown"]));
    expect(needs.filter((n) => n.blocks)).toEqual([]);
    for (const n of needs) expect(n.fixAt?.startsWith("/"), n.id).toBe(true);
  });

  it("the wizard's steps are doors on their stones, each with the boxes drawn in it", () => {
    const steps = roadItems(input()).filter((it) => it.source === "wizard");
    // One setup journey (the lead, 2 Dec 2026, item 40): Map & styling on Say what it is for (40a), Go live's hosting on
    // Host. The guide, Identity and the needs ride on their launch rows (below), so they are not listed twice.
    expect(steps.map((s) => [s.id, s.stone, s.state])).toEqual([
      ["images", "name", "door"],
      ["numbers", "money", "door"],
      ["content", "modules", "door"],
      ["map", "purpose", "door"],
      ["technical", "host", "door"],
    ]);
    expect(steps.find((s) => s.id === "images")?.fields).toContain("images.logo");
    // The currency is drawn with the money on the road (item 40).
    expect(steps.find((s) => s.id === "numbers")?.fields).toEqual(["project.fiatCurrency"]);
  });

  it("NOTHING ASKED TWICE: a step and the launch row asking the same thing are one item, the row", () => {
    const items = roadItems(input());
    const joined = items.filter((it) => it.wizard);
    expect(joined.map((it) => [it.id, it.wizard, it.stone, it.source])).toEqual([
      ["brand-basics", "identity", "name", "launch"],
      ["gps-written", "needs", "purpose", "launch"],
      ["assistant-key", "guide", "purpose", "launch"],
    ]);
    expect(joined[0].fields).toContain("project.name");
    // Each thing is asked once.
    for (const step of ["identity", "needs", "guide"]) expect(items.filter((it) => it.id === step || it.wizard === step)).toHaveLength(1);
  });

  it("a step with no row on this road is still listed as its own step", () => {
    const rows = input().rows.filter((r) => r.id !== "brand-basics");
    const items = roadItems({ ...input(), rows });
    expect(items.find((it) => it.source === "wizard" && it.id === "identity")?.stone).toBe("name");
  });
});

describe("THE READER'S OWN SIGNING, on the Claim stone (a founder plays by the same rules)", () => {
  it("a founder below the member rung: the Claim stone is not walked, and the door is the membership agreement", () => {
    const view = roadView({ ...input(), you: { member: false, commitment: "Love Letter" } });
    const claim = view.stones.find((s) => s.id === "claim")!;
    expect(claim.state).toBe("current");
    const signed = claim.conditions.find((c) => c.id === "signed")!;
    expect(signed).toMatchObject({ met: false, blocks: false, holdsStone: true, fixAt: "/love-letter", title: "You have signed the Love Letter" });
    expect(signed.proof).toContain("Sign the Love Letter, and once the village accepts your signing you are a member.");
    // It holds the stone and never the vote: the road's number is the vote's alone.
    expect(view.blocking).toBe(0);
    expect(view.vote.canOpen).toBe(true);
  });

  it("signed and accepted: the stone is walked", () => {
    const view = roadView({ ...input(), you: { member: true, commitment: "Love Letter" } });
    expect(view.stones.find((s) => s.id === "claim")!.state).toBe("walked");
    expect(view.walked).toBe(13);
  });

  it("with no reader, the Claim stone says nothing about anybody", () => {
    expect(roadView(input()).stones.find((s) => s.id === "claim")!.conditions.map((c) => c.id)).toEqual(["claimed"]);
  });
});

describe("ONE PROGRESS (the one setup road, item 40): each Make this yours step measured on its stone", () => {
  const filledName = { project: { name: "Riverbend", tagline: "By the river", memberName: "neighbour", location: "The valley", footerBlurb: "Come by." }, images: {}, setup: { numbers: true } };

  it("takes each step's state from the wizard's own measure of the stored brand", () => {
    const steps = roadItems({ ...input(), wizard: measureSetup(filledName as any) }).filter((it) => it.source === "wizard");
    const state = (id: string) => steps.find((s) => s.id === id)?.state;
    expect(state("images")).toBe("open");
    // A ticked step, which the wizard counts by the founder's own tick.
    expect(state("numbers")).toBe("done");
    // Nothing the road can measure and nothing ticked: a door, out of the count, never "to do" and never a guess.
    expect(state("technical")).toBe("door");
    expect(steps.find((s) => s.id === "images")?.detail).toMatch(/^Still blank: /);
  });

  it("a joined row keeps its own check; only an optional row takes the step's done too", () => {
    const rowsWith = (state: "ok" | "missing") => input().rows.map((r) => (["brand-basics", "assistant-key"].includes(r.id) ? { ...r, state } : r));
    const blankName = { project: { tagline: "By the river" }, images: {}, setup: { guide: true, identity: true } };
    const items = roadItems({ ...input(), rows: rowsWith("missing"), wizard: measureSetup(blankName as any) });
    const of = (id: string) => items.find((it) => it.id === id)!;
    // The name's row blocks launch and decides alone, whatever was ticked in the wizard.
    expect(of("brand-basics").state).toBe("open");
    expect(of("brand-basics").detail).toContain("Still blank: ");
    // The guide's row is optional: a village that brought its own agent is done by the step's tick.
    expect(of("assistant-key").state).toBe("done");
    const ok = roadItems({ ...input(), rows: rowsWith("ok"), wizard: measureSetup(blankName as any) });
    expect(ok.find((it) => it.id === "brand-basics")!.state).toBe("done");
  });

  it("a brand that could not be read leaves every step unknown, and no measure at all leaves the doors as they were", () => {
    expect(roadItems({ ...input(), wizard: measureSetup(null) }).filter((it) => it.source === "wizard").every((s) => s.state === "unknown")).toBe(true);
    expect(roadItems(input()).filter((it) => it.source === "wizard").every((s) => s.state === "door")).toBe(true);
  });

  it("never blocks a stone: the steps are counted, not held against the vote", () => {
    const view = roadView({ ...input(), wizard: measureSetup({ project: {}, images: {}, setup: {} } as any) });
    for (const stone of view.stones) for (const it of stone.items.filter((i) => i.source === "wizard")) expect(it.blocks).toBe(false);
  });
});
