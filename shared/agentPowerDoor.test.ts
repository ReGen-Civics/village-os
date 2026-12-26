/**
 * THE POWER-GROUP DOOR'S RULE (the lead, 1 Dec 2026: "Also I want you to have the power to help me create these power
 * groups, you can do these as long as you have direct permission from me and record that I gave you permission to do
 * so."; shared/agentPowerDoor.ts).
 *
 *   routes   exactly the two power-group writes the admin routes give a person, and nothing else
 *   never    every power on the lead's never-list is refused, by name in plain words, and ordinary powers pass
 *   group    a group that is missing, an example, opens the admin panel or carries a never-list power is refused
 *   holder   an agent account is never a holder, the agent's own holder is never moved by it, and the person is read
 *   detail   the person's Yes names the group, each power and the person in plain words
 *   kept     the floor's stillAPersons line says exactly what the door opens and never does
 */
import { describe, expect, it } from "vitest";
import { fullAccessDecision, FULL_ACCESS_KEPT } from "./agentFullAccess";
import { BREAK_GLASS_SEAT, CAPABILITY_LABELS } from "./capabilities";
import {
  isPowerDoorNever,
  POWER_DOOR_KEPT,
  POWER_DOOR_WORDS,
  powerDoorDetail,
  powerDoorEcho,
  powerDoorProblem,
  powerDoorWrite,
  type PowerDoorFacts,
} from "./agentPowerDoor";

const HOLDER = "u-lead";
const group = (over: Partial<PowerDoorFacts["group"]> = {}): PowerDoorFacts["group"] => ({
  found: true,
  id: "g-garden",
  name: "Garden Keepers",
  capabilities: ["event.manage"],
  grantsAdmin: false,
  isExample: false,
  ...over,
});
const person = (over: Partial<NonNullable<PowerDoorFacts["person"]>> = {}) => ({ found: true, id: "u-ana", name: "Ana Lopez", isAgent: false, ...over });

/** The never-list the lead's words and the coordinator's brief name, by key. */
const NEVER = [
  "steward.veto", BREAK_GLASS_SEAT, "operator.secrets", "operator.accounts", "operator.config", "operator.recover", "power.assign",
  "cash.pay", "role.pay", "token.mint", "exchange.manage", "exchange.buy", "redemption.confirm", "moon.approve", "pot.steward", "terms.read",
  "quest.consent", "org.seatAgent",
];

describe("the door's routes", () => {
  it("opens renaming or rewording a group, with its id", () => {
    expect(powerDoorWrite("PUT", "/api/admin/roles/g-1/words")).toMatchObject({ kind: "group_words", groupId: "g-1" });
    for (const [m, p] of [["POST", "/api/admin/roles/g-1/words"], ["PUT", "/api/admin/roles/../words"], ["PUT", "/api/admin/roles/g-1/words/x"]]) expect(powerDoorWrite(m!, p!), `${m} ${p}`).toBeNull();
  });

  it("opens making a group, born empty", () => {
    expect(powerDoorWrite("POST", "/api/admin/roles")).toMatchObject({ kind: "group_create", groupId: "" });
    for (const [m, p] of [["PUT", "/api/admin/roles"], ["DELETE", "/api/admin/roles"], ["POST", "/api/admin/role"]]) expect(powerDoorWrite(m!, p!), `${m} ${p}`).toBeNull();
  });

  it("opens exactly the power write and the holder write, with the group's id", () => {
    expect(powerDoorWrite("PUT", "/api/admin/roles/g-1/capabilities")).toMatchObject({ kind: "group_power", groupId: "g-1" });
    expect(powerDoorWrite("post", "/api/admin/roles/g-1/holders")).toMatchObject({ kind: "group_holder", groupId: "g-1" });
    for (const [m, p] of [["POST", "/api/admin/roles/g-1/capabilities"], ["PUT", "/api/admin/roles/g-1/holders"], ["PUT", "/api/admin/roles/g-1/admin-access"], ["PUT", "/api/admin/roles/g-1"], ["PUT", "/api/admin/roles/../capabilities"], ["PUT", "/api/admin/capabilities/x/holding"]]) {
      expect(powerDoorWrite(m!, p!), `${m} ${p}`).toBeNull();
    }
  });

  it("is reached through full access, and still never for any other agent", () => {
    for (const p of ["/api/admin/roles/g-1/capabilities", "/api/admin/roles/g-1/holders"]) {
      const m = p.endsWith("holders") ? "POST" : "PUT";
      expect(fullAccessDecision(m, p, { paths: [] }, HOLDER, { fullAccess: true })).toMatchObject({ ok: true, write: true, fullAccess: true });
      expect(fullAccessDecision(m, p, { paths: [] }, HOLDER, {}).ok).toBe(false);
    }
  });
});

describe("the never-list", () => {
  it("refuses every power the lead's list names", () => {
    for (const cap of NEVER) expect(isPowerDoorNever(cap), cap).toBe(true);
  });

  it("refuses any key whose name reads as a secret, erasure, an agent, a token, the veto or the admin panel", () => {
    for (const cap of ["future.secret_keys", "member.erase", "member.anonymise", "agents.mint", "token.burn", "council.veto", "panel.admin", "break-glass.use", ""]) {
      expect(isPowerDoorNever(cap), cap).toBe(true);
    }
  });

  it("lets ordinary powers through", () => {
    for (const cap of ["event.manage", "story.tell", "org.seat", "map.edit", "library.keep", "forum.moderate"]) expect(isPowerDoorNever(cap), cap).toBe(false);
  });

  it("refuses a power write naming one, in plain words, whatever the permission", () => {
    for (const cap of NEVER) {
      const problem = powerDoorProblem("group_power", { capabilities: ["event.manage", cap] }, { group: group() }, HOLDER);
      expect(problem, cap).toBe(POWER_DOOR_WORDS.never(CAPABILITY_LABELS[cap as keyof typeof CAPABILITY_LABELS] ?? cap));
    }
  });
});

describe("the group", () => {
  it("refuses a group that is missing, an example, opens the admin panel, or already carries a never-list power", () => {
    const ask = { capabilities: ["event.manage", "story.tell"] };
    expect(powerDoorProblem("group_power", ask, null, HOLDER)).toBe(POWER_DOOR_WORDS.noFacts);
    expect(powerDoorProblem("group_power", ask, { group: group({ found: false }) }, HOLDER)).toBe(POWER_DOOR_WORDS.noGroup);
    expect(powerDoorProblem("group_power", ask, { group: group({ isExample: true }) }, HOLDER)).toBe(POWER_DOOR_WORDS.example);
    expect(powerDoorProblem("group_power", ask, { group: group({ grantsAdmin: true }) }, HOLDER)).toBe(POWER_DOOR_WORDS.carries("Garden Keepers"));
    // Taking the veto away is as refused as giving it: the agent never touches a group that carries it.
    expect(powerDoorProblem("group_power", ask, { group: group({ capabilities: ["steward.veto", "event.manage"] }) }, HOLDER)).toBe(POWER_DOOR_WORDS.carries("Garden Keepers"));
    expect(powerDoorProblem("group_holder", { userId: "u-ana" }, { group: group({ capabilities: ["cash.pay"] }), person: person() }, HOLDER)).toBe(POWER_DOOR_WORDS.carries("Garden Keepers"));
  });

  it("asks for the whole list, as the Handover sends it", () => {
    expect(powerDoorProblem("group_power", { capabilities: "event.manage" }, { group: group() }, HOLDER)).toBe(POWER_DOOR_WORDS.shape);
    expect(powerDoorProblem("group_power", {}, { group: group() }, HOLDER)).toBe(POWER_DOOR_WORDS.shape);
  });

  it("lets an ordinary change of an ordinary group through", () => {
    expect(powerDoorProblem("group_power", { capabilities: ["event.manage", "story.tell"] }, { group: group() }, HOLDER)).toBeNull();
  });
});

describe("a new group", () => {
  const ask = { name: "Garden Keepers", purpose: "Tend the shared gardens and their tools." };

  it("takes exactly a name and a purpose, and needs no facts", () => {
    expect(powerDoorProblem("group_create", ask, null, HOLDER)).toBeNull();
    for (const body of [{ ...ask, capabilities: ["event.manage"] }, { ...ask, grantsAdmin: true }, { ...ask, holders: ["u-ana"] }, { name: "Garden Keepers" }, { name: 3, purpose: "x" }, [], null]) {
      expect(powerDoorProblem("group_create", body, null, HOLDER), JSON.stringify(body)).toBe(POWER_DOOR_WORDS.createShape);
    }
  });

  it("refuses a group whose own words name a never-list power", () => {
    for (const words of [{ name: "Veto Keepers", purpose: "Hold the steward's veto." }, { name: "Admins", purpose: "Open the admin panel." }, { name: "Treasury", purpose: "Keep the treasury in order." }, { name: "Garden", purpose: "Handle the secrets for the garden." }, { name: "Erasers", purpose: "Erase members who leave." }]) {
      expect(powerDoorProblem("group_create", words, null, HOLDER), words.name).toBe(POWER_DOOR_WORDS.createWords);
    }
  });

  it("says in plain words that it is born empty, with its purpose", () => {
    expect(powerDoorDetail("group_create", ask, null)).toMatchObject({
      group: "Garden Keepers",
      adds: [],
      sentence: "Makes a new power group, Garden Keepers, with no powers and nobody in it. What it is for: Tend the shared gardens and their tools.",
    });
  });
});

describe("a group's words", () => {
  it("takes a name, a purpose or both, and nothing else", () => {
    for (const body of [{ name: "Garden Tenders" }, { purpose: "Tend the shared gardens and their tools." }, { name: "Garden Tenders", purpose: "Tend the shared gardens and their tools." }]) {
      expect(powerDoorProblem("group_words", body, { group: group() }, HOLDER), JSON.stringify(body)).toBeNull();
    }
    for (const body of [{}, { name: "Garden Tenders", capabilities: ["event.manage"] }, { name: "Garden Tenders", grantsAdmin: true }, { name: 3 }, { purpose: ["x"] }, null]) {
      expect(powerDoorProblem("group_words", body, { group: group() }, HOLDER), JSON.stringify(body)).toBe(POWER_DOOR_WORDS.wordsShape);
    }
  });

  it("never rewords a group that carries a never-list power, or names one in its new words", () => {
    expect(powerDoorProblem("group_words", { name: "Garden Tenders" }, { group: group({ capabilities: ["steward.veto"] }) }, HOLDER)).toBe(POWER_DOOR_WORDS.carries("Garden Keepers"));
    expect(powerDoorProblem("group_words", { name: "Garden Tenders" }, { group: group({ grantsAdmin: true }) }, HOLDER)).toBe(POWER_DOOR_WORDS.carries("Garden Keepers"));
    expect(powerDoorProblem("group_words", { name: "Garden Tenders" }, { group: group({ isExample: true }) }, HOLDER)).toBe(POWER_DOOR_WORDS.example);
    expect(powerDoorProblem("group_words", { name: "Garden Tenders" }, null, HOLDER)).toBe(POWER_DOOR_WORDS.noFacts);
    for (const body of [{ name: "Treasury Keepers" }, { purpose: "Hold the steward's veto for the garden." }, { name: "Admins" }]) {
      expect(powerDoorProblem("group_words", body, { group: group() }, HOLDER), JSON.stringify(body)).toBe(POWER_DOOR_WORDS.createWords);
    }
  });

  it("says the old name and the new, and that its powers and holders stay", () => {
    expect(powerDoorDetail("group_words", { name: "Garden Tenders" }, { group: group() }).sentence).toBe("Renames the power group Garden Keepers to Garden Tenders. Its powers and holders stay as they are.");
    expect(powerDoorDetail("group_words", { purpose: "Tend the shared gardens." }, { group: group() }).sentence).toBe("Rewords what the power group Garden Keepers is for: Tend the shared gardens. Its powers and holders stay as they are.");
    expect(powerDoorDetail("group_words", { name: "Garden Tenders", purpose: "Tend the gardens" }, { group: group() }).sentence).toBe("Renames the power group Garden Keepers to Garden Tenders, and rewords what it is for: Tend the gardens. Its powers and holders stay as they are.");
  });

  it("carries the group's name in the echo, so a rename between the calls is asked again", () => {
    expect(powerDoorEcho({ group: group({ name: "Garden Tenders" }) })).not.toEqual(powerDoorEcho({ group: group() }));
  });
});

describe("the holder", () => {
  it("never makes an agent account a holder, nor takes one out, the agent's own included", () => {
    for (const action of ["add", "remove"]) {
      expect(powerDoorProblem("group_holder", { userId: "u-agent", action }, { group: group(), person: person({ id: "u-agent", isAgent: true }) }, HOLDER), action).toBe(POWER_DOOR_WORDS.agentHolder);
    }
  });

  it("never moves the person it acts for, and reads the person the body names", () => {
    expect(powerDoorProblem("group_holder", { userId: HOLDER }, { group: group(), person: person({ id: HOLDER }) }, HOLDER)).toBe(POWER_DOOR_WORDS.self);
    expect(powerDoorProblem("group_holder", { userId: "u-ghost" }, { group: group(), person: person({ id: "u-ghost", found: false }) }, HOLDER)).toBe(POWER_DOOR_WORDS.noPerson);
    expect(powerDoorProblem("group_holder", { userId: "u-ana" }, { group: group(), person: person({ id: "u-other" }) }, HOLDER)).toBe(POWER_DOOR_WORDS.noPerson);
    expect(powerDoorProblem("group_holder", {}, { group: group(), person: null }, HOLDER)).toBe(POWER_DOOR_WORDS.noPerson);
    expect(powerDoorProblem("group_holder", { userId: "u-ana", action: "promote" }, { group: group(), person: person() }, HOLDER)).toBe(POWER_DOOR_WORDS.action);
    // Moving the end of a place that runs is not what the person's Yes says, so it never goes through here.
    expect(powerDoorProblem("group_holder", { userId: "u-ana", termEndsOn: "2030-01-31", insteadOf: "2030-03-31" }, { group: group(), person: person() }, HOLDER)).toBe(POWER_DOOR_WORDS.moveEnd);
    expect(powerDoorProblem("group_holder", { userId: "u-ana", termEndsOn: "2030-01-31", insteadOf: null }, { group: group(), person: person() }, HOLDER)).toBe(POWER_DOOR_WORDS.moveEnd);
    expect(powerDoorProblem("group_holder", { userId: "u-ana", termEndsOn: "2030-01-31" }, { group: group(), person: person() }, HOLDER)).toBeNull();
  });

  it("lets a person be added or taken out", () => {
    expect(powerDoorProblem("group_holder", { userId: "u-ana" }, { group: group(), person: person() }, HOLDER)).toBeNull();
    expect(powerDoorProblem("group_holder", { userId: "u-ana", action: "remove" }, { group: group(), person: person() }, HOLDER)).toBeNull();
  });
});

describe("what the person reads before pressing Yes", () => {
  it("names the group and each power given and taken away, in plain words", () => {
    const d = powerDoorDetail("group_power", { capabilities: ["story.tell"] }, { group: group() });
    expect(d).toMatchObject({ group: "Garden Keepers", adds: [CAPABILITY_LABELS["story.tell"]], removes: [CAPABILITY_LABELS["event.manage"]], person: null });
    expect(d.sentence).toContain("Garden Keepers");
    expect(d.sentence).toContain(CAPABILITY_LABELS["story.tell"]);
    expect(d.sentence).toContain(CAPABILITY_LABELS["event.manage"]);
  });

  it("names the person and the group for a holder", () => {
    expect(powerDoorDetail("group_holder", { userId: "u-ana" }, { group: group(), person: person() })).toMatchObject({ person: "Ana Lopez", action: "add", sentence: "Makes Ana Lopez a holder of the power group Garden Keepers, with every power it carries." });
    expect(powerDoorDetail("group_holder", { userId: "u-ana", action: "remove" }, { group: group(), person: person() }).sentence).toBe("Takes Ana Lopez out of the power group Garden Keepers.");
  });

  it("carries the facts in the echo, so a group that changed between the calls is asked again", () => {
    const before = powerDoorEcho({ group: group() });
    expect(powerDoorEcho({ group: group({ capabilities: ["event.manage", "story.tell"] }) })).not.toEqual(before);
    expect(powerDoorEcho({ group: group(), person: person() })).toMatchObject({ person: "u-ana", personIsAgent: false });
  });
});

describe("the floor says what the door opens and never does", () => {
  it("lists it under stillAPersons", () => {
    expect(FULL_ACCESS_KEPT).toContain(POWER_DOOR_KEPT);
    for (const w of ["your Yes in the app", "permission quoted", "making a group", "giving a group its powers", "adding or removing a holder", "born with no powers and nobody in it", "steward's veto", "break-glass", "admin panel", "secrets power", "money or pay power", "erasure", "agent accounts", "never makes an agent account a holder", "renaming or rewording one", "a group's words never carry its powers or holders"]) {
      expect(POWER_DOOR_KEPT, w).toContain(w);
    }
  });
});
