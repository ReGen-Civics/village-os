/**
 * EVERY ITEM HAS A STONE, by a line somebody wrote.
 *
 * The road is one list made of four (shared/roadStones.ts). This holds the
 * making: each launch row, seed, module need, wizard step and wizard field
 * that exists today sits on exactly one of the fourteen stones, no table names
 * an id that is gone, and the fourteen ids are the fourteen they have always
 * been.
 *
 * When this fails on an item with no stone, the fix is one line in the table
 * the message names. It is never a wider fallback.
 */
import { describe, expect, it } from "vitest";
import { IDENTITY_WIZARD_FIELDS, SETUP_STEPS } from "../client/src/components/admin/setupProgress";
import { SEEDS } from "./guilds";
import { LAUNCH_REQUIREMENTS } from "./launchRequirements";
import { MODULES } from "./modules";
import {
  LAUNCH_ROW_PREFIX_STONES,
  LAUNCH_ROW_STONES,
  NEED_STONES,
  ROAD_PATH,
  ROAD_STONE_IDS,
  ROAD_WIZARD_STEPS,
  SEED_STONES,
  WIZARD_FIELD_STEPS,
  WIZARD_STEP_STONES,
  isRoadStoneId,
  needKey,
  roadStonePath,
  stoneOfLaunchRow,
  stoneOfNeed,
  stoneOfSeed,
  stoneOfWizardField,
  stoneOfWizardStep,
} from "./roadStones";

const everyNeed = MODULES.flatMap((m) => (m.setupNeeds ?? []).map((n) => ({ module: m.id, need: n.id })));

describe("the fourteen stones", () => {
  it("THE IDS NEVER CHANGE: these fourteen, in this order", () => {
    // A stone's id is its address, what a village's record holds and where an old link lands. Add to the end, never rename.
    expect([...ROAD_STONE_IDS]).toEqual([
      "host",
      "claim",
      "name",
      "purpose",
      "modules",
      "agreements",
      "people",
      "seating",
      "connect",
      "money",
      "honour",
      "rehearse",
      "handover",
      "vote",
    ]);
    expect(new Set(ROAD_STONE_IDS).size).toBe(14);
  });

  it("a stone's address is the road plus its id", () => {
    expect(ROAD_PATH).toBe("/admin/road");
    expect(roadStonePath("purpose")).toBe("/admin/road/purpose");
    expect(isRoadStoneId("vote")).toBe(true);
    expect(isRoadStoneId("launch")).toBe(false);
    expect(isRoadStoneId(undefined)).toBe(false);
  });
});

describe("every launch row has a stone", () => {
  it("each row that exists today is placed by a line or by its listing prefix, never by the fallback", () => {
    const unplaced = LAUNCH_REQUIREMENTS.filter((r) => stoneOfLaunchRow(r).placed === "fallback").map((r) => r.id);
    expect(unplaced, "add each to LAUNCH_ROW_STONES in shared/roadStones.ts").toEqual([]);
    for (const r of LAUNCH_REQUIREMENTS) expect(isRoadStoneId(stoneOfLaunchRow(r).stone), r.id).toBe(true);
  });

  it("no line names a row that is gone", () => {
    const ids = new Set(LAUNCH_REQUIREMENTS.map((r) => r.id));
    expect(Object.keys(LAUNCH_ROW_STONES).filter((id) => !ids.has(id))).toEqual([]);
  });

  it("a generated listing row is placed by how its id starts, all three kinds", () => {
    expect(LAUNCH_ROW_PREFIX_STONES.map(([p]) => p)).toEqual(["listing-member-driver-", "listing-credential-", "listing-lent-key-"]);
    for (const id of ["listing-member-driver-newthing", "listing-credential-newthing", "listing-lent-key-newthing"]) {
      expect(stoneOfLaunchRow({ id })).toEqual({ stone: "connect", placed: "prefix" });
    }
    // No typed row hides behind a prefix: a typed line always decides first.
    for (const id of Object.keys(LAUNCH_ROW_STONES)) expect(LAUNCH_ROW_PREFIX_STONES.some(([p]) => id.startsWith(p)), id).toBe(false);
  });

  it("the four rows between one village and its vote sit on the four stones the plan names", () => {
    expect(stoneOfLaunchRow({ id: "gps-written" }).stone).toBe("purpose");
    expect(stoneOfLaunchRow({ id: "closing-policy-named" }).stone).toBe("agreements");
    expect(stoneOfLaunchRow({ id: "issuance-cap" }).stone).toBe("money");
    expect(stoneOfLaunchRow({ id: "backups-drilled" }).stone).toBe("host");
  });

  it("a row nobody has placed is still on the road, on the stone for the group the old page drew it in", () => {
    expect(stoneOfLaunchRow({ id: "a-forks-own-row", group: "governance" })).toEqual({ stone: "agreements", placed: "fallback" });
    expect(stoneOfLaunchRow({ id: "a-forks-own-row" })).toEqual({ stone: "modules", placed: "fallback" });
  });
});

describe("every seed has a stone", () => {
  it("each seed follows its launch row, or has a line of its own", () => {
    const unplaced = SEEDS.filter((s) => stoneOfSeed(s).placed === "fallback").map((s) => s.id);
    expect(unplaced, "add each to SEED_STONES in shared/roadStones.ts").toEqual([]);
  });

  it("a seed that names a launch row sits on that row's stone", () => {
    const withRow = SEEDS.filter((s) => s.launchRequirement);
    expect(withRow.length).toBeGreaterThan(5);
    for (const s of withRow) {
      expect(stoneOfSeed(s), s.id).toEqual({ stone: stoneOfLaunchRow({ id: s.launchRequirement! }).stone, placed: "row" });
    }
    // The line that used to be easy to get wrong: the backup token is a host variable, and its proof is the drill.
    expect(stoneOfSeed(SEEDS.find((s) => s.id === "backup-export-token")!).stone).toBe("host");
  });

  it("no line names a seed that is gone, and none repeats a seed its row already places", () => {
    const byId = new Map(SEEDS.map((s) => [s.id, s]));
    expect(Object.keys(SEED_STONES).filter((id) => !byId.has(id))).toEqual([]);
    expect(Object.keys(SEED_STONES).filter((id) => byId.get(id)?.launchRequirement)).toEqual([]);
  });
});

describe("every module need has a stone", () => {
  it("each need of each module is placed by a line", () => {
    expect(everyNeed.length).toBeGreaterThan(20);
    const unplaced = everyNeed.filter((n) => stoneOfNeed(n.module, n.need).placed === "fallback").map((n) => needKey(n.module, n.need));
    expect(unplaced, "add each to NEED_STONES in shared/roadStones.ts").toEqual([]);
  });

  it("no line names a need that is gone", () => {
    const keys = new Set(everyNeed.map((n) => needKey(n.module, n.need)));
    expect(Object.keys(NEED_STONES).filter((k) => !keys.has(k))).toEqual([]);
  });
});

describe("every wizard step and field has a stone", () => {
  it("the steps are the wizard's own eight, by its keys and its labels", () => {
    expect(ROAD_WIZARD_STEPS).toEqual(SETUP_STEPS.map((s) => s.key));
    for (const s of SETUP_STEPS) {
      expect(stoneOfWizardStep(s.key).placed, s.key).toBe("table");
      expect(WIZARD_STEP_STONES[s.key].label, s.key).toBe(s.label);
    }
  });

  it("every box the wizard publishes is placed, on the stone of the step it is drawn in", () => {
    const published = [
      ...IDENTITY_WIZARD_FIELDS.map(([key]) => ({ field: `project.${key}`, step: "identity" })),
      ...SETUP_STEPS.flatMap((s) => s.fields.map((f) => ({ field: `${f.group}.${f.key}`, step: s.key }))),
    ];
    expect(published.length).toBeGreaterThan(15);
    const unplaced = published.filter((p) => stoneOfWizardField(p.field).placed === "fallback").map((p) => p.field);
    expect(unplaced, "add each to WIZARD_FIELD_STEPS in shared/roadStones.ts").toEqual([]);
    for (const p of published) expect(WIZARD_FIELD_STEPS[p.field], p.field).toBe(p.step);
  });

  it("no line names a step that is gone", () => {
    const steps = new Set<string>(SETUP_STEPS.map((s) => s.key));
    expect(Object.values(WIZARD_FIELD_STEPS).filter((s) => !steps.has(s))).toEqual([]);
  });
});

describe("one stone each", () => {
  it("no launch row is claimed by two tables that disagree: an exact entry and a prefix, or two prefixes, name one stone", () => {
    // That every row answers some stone is the type and the fallback's job; this pins the case they cannot see.
    const clash: string[] = [];
    for (const r of LAUNCH_REQUIREMENTS) {
      const stones = new Set<string>(LAUNCH_ROW_PREFIX_STONES.filter(([p]) => r.id.startsWith(p)).map(([, s]) => s));
      const exact = LAUNCH_ROW_STONES[r.id];
      if (exact) stones.add(exact);
      if (stones.size > 1) clash.push(`${r.id}: ${Array.from(stones).join(", ")}`);
    }
    expect(clash).toEqual([]);
    // And every stone a table names is one of the fourteen.
    const named = [
      ...Object.values(LAUNCH_ROW_STONES),
      ...LAUNCH_ROW_PREFIX_STONES.map(([, s]) => s),
      ...Object.values(SEED_STONES),
      ...Object.values(NEED_STONES),
      ...Object.values(WIZARD_STEP_STONES).map((w) => w.stone),
    ];
    expect(named.filter((s) => !isRoadStoneId(s))).toEqual([]);
  });
});
