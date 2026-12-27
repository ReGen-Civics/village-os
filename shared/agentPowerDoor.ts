/**
 * THE POWER-GROUP DOOR FOR THE FULL-ACCESS SEAT'S AGENT (the lead, 1 Dec 2026; the record is in the header of
 * shared/agentAdmin.ts).
 *
 *   "Also I want you to have the power to help me create these power groups, you can do these as long as you have
 *   direct permission from me and record that I gave you permission to do so."
 *
 * WHAT IT COVERS: the power-group writes the admin routes give a person, reached through `admin_request` by the
 * full-access seat's agent only:
 *   make a group, born empty        POST /api/admin/roles   { name, purpose }   (the power-groups lane's route,
 *                                   server/routes/powerGroupCreate.ts, landing in the same train)
 *   give a group its powers         PUT  /api/admin/roles/:id/capabilities
 *   add or remove a group's holder  POST /api/admin/roles/:id/holders   (action add or remove)
 *   rename a group or reword it     PUT  /api/admin/roles/:id/words   { name?, purpose? }   (the power-groups lane's
 *                                   route, 2 Dec 2026; the id never changes)
 * The door opens no route of its own and adds nothing the admin routes do not already allow a person.
 *
 * WHAT EVERY ONE NEEDS: the holder's Yes, pressed in the app on exactly this write (shared/agentWriteConfirm.ts, as
 * for every full-access write), naming the group, each power and the person in plain words (`powerDoorDetail`);
 * approvedBy and approvalNote in the body, quoting the lead's permission in that chat; and the server's own facts about
 * the group and the person, read fresh at both calls and carried in the echo the confirmToken covers, so a group that
 * changed between the two calls is asked again.
 *
 * WHAT IT NEVER DOES, whatever the permission (`isPowerDoorNever`, `powerDoorProblem`): hand out or take away the
 * steward's veto, the break-glass, the admin panel, a secrets power, a money or pay power, erasure, or a power over the
 * agent accounts or their tokens; touch a group that already carries one of those, or opens the admin panel; or make
 * an agent account a holder, the agent's own included. The one capability gate and BADGE_GRANTABLE stay the
 * authority: the route still asks the gate as the holder, and this only refuses more. Pure.
 */
import { isFloorCapability } from "./agentAdmin";
import { CAPABILITY_LABELS, type Capability } from "./capabilities";

export type PowerDoorKind = "group_create" | "group_power" | "group_holder" | "group_words";

/** The power-group writes the door opens, by route. */
export const POWER_DOOR_ROUTES: ReadonlyArray<{ method: "PUT" | "POST"; path: string; kind: PowerDoorKind; label: string }> = [
  { method: "POST", path: "/api/admin/roles", kind: "group_create", label: "Make a power group, with no powers and nobody in it" },
  { method: "PUT", path: "/api/admin/roles/:id/capabilities", kind: "group_power", label: "Give a power group its powers" },
  { method: "POST", path: "/api/admin/roles/:id/holders", kind: "group_holder", label: "Add or remove a holder of a power group" },
  { method: "PUT", path: "/api/admin/roles/:id/words", kind: "group_words", label: "Rename a power group, or reword what it is for" },
];

const SEGMENT = /^[A-Za-z0-9._~-]+$/;

/** The door write this call is, with the group's id, or null. Pure. */
export function powerDoorWrite(method: string, path: string): { kind: PowerDoorKind; label: string; groupId: string } | null {
  const m = String(method ?? "").toUpperCase();
  const got = String(path ?? "").split("/");
  for (const r of POWER_DOOR_ROUTES) {
    const want = r.path.split("/");
    if (m !== r.method || want.length !== got.length) continue;
    let groupId = "";
    const ok = want.every((w, i) => {
      if (w === ":id") {
        groupId = got[i] ?? "";
        return SEGMENT.test(groupId) && !/^\.+$/.test(groupId);
      }
      return w === got[i];
    });
    if (ok) return { kind: r.kind, label: r.label, groupId };
  }
  return null;
}

/**
 * Powers the floor's capability check does not already name, which the lead's list keeps: seating an agent (a power
 * over the agent accounts) and releasing value on a quest (money, the floor's `quest-claims` value area).
 */
export const POWER_DOOR_NEVER_EXTRA: readonly string[] = ["org.seatAgent", "quest.consent"];

/** A key whose name reads as a secret, erasure, an agent, a token, the veto, the break-glass or the admin panel. */
const NEVER_WORDS = /secret|eras|anonymi|forget|agent|token|veto|break-?glass|admin|override/i;

/** A power the door never gives or takes away, whatever the permission. Pure. */
export function isPowerDoorNever(cap: string): boolean {
  const c = String(cap ?? "").trim();
  return !c || isFloorCapability(c) || POWER_DOOR_NEVER_EXTRA.includes(c) || NEVER_WORDS.test(c);
}

/** What the server knows about the group, and the person a holder write names, read fresh at each call. */
export interface PowerDoorFacts {
  group: { found: boolean; id: string; name: string; capabilities: readonly string[]; grantsAdmin: boolean; isExample: boolean };
  /** For a holder write: the person the body names. */
  person?: { found: boolean; id: string; name: string; isAgent: boolean } | null;
}

export const POWER_DOOR_WORDS = {
  noGroup: "There is no power group by that id, so nothing was written.",
  example: "That power group is a standing example, so nothing was written.",
  createShape: "Send name and purpose only: a new group is born with no powers and nobody in it, and gets its powers and holders as their own steps.",
  wordsShape: "Send a new name, a new purpose, or both, and nothing else: a group's words never carry its powers or its holders.",
  createWords: "A new group's name or purpose names the veto, the break-glass, the admin panel, secrets, money, erasure or the agent accounts. A person makes that group in the app.",
  never: (labels: string) => `The agent never gives or takes away ${labels}, whatever the permission. A person does it in the app.`,
  carries: (group: string) => `${group} carries a power the agent never touches (the veto, the break-glass, the admin panel, secrets, money, erasure or the agent accounts), so a person changes it in the app.`,
  agentHolder: "An agent account is never made the holder of a power group, the agent's own included. A person does it in the app.",
  self: "The agent never adds or removes the person it acts for. A person does it in the app.",
  noPerson: "Name the member by userId, someone with an account here, so nothing was written.",
  action: "Say action: add or remove.",
  moveEnd: "The agent does not move the end date of a place somebody holds. A person does it in the app.",
  shape: "Send capabilities: the whole list of powers the group should carry, as the Handover does.",
  noFacts: "The platform could not read this power group, so nothing was written.",
} as const;

const labelOf = (cap: string): string => CAPABILITY_LABELS[cap as Capability] ?? cap;

const requestedCaps = (body: unknown): string[] | null => {
  const b = body && typeof body === "object" ? (body as Record<string, unknown>) : {};
  return Array.isArray(b.capabilities) && b.capabilities.every((c) => typeof c === "string") ? (b.capabilities as string[]).map((c) => c.trim()) : null;
};

const holderAsk = (body: unknown): { userId: string; action: "add" | "remove" | null } => {
  const b = body && typeof body === "object" ? (body as Record<string, unknown>) : {};
  const action = b.action === undefined || b.action === "add" ? "add" : b.action === "remove" ? "remove" : null;
  return { userId: typeof b.userId === "string" ? b.userId.trim() : "", action };
};

/** Exactly the two fields a new group takes. */
const CREATE_FIELDS = ["name", "purpose"];

/** A new group's own words reading as a never-list power: the name or purpose of a group that would guard the village. */
const NEVER_GROUP_WORDS = /veto|break-?glass|admin|secret|treasur|ledger|payout|payment|\bpay\b|money|mint|eras|anonymi|agent account|token/i;

/** The new group a create write asks for, or null when its body is not exactly a name and a purpose. Pure. */
export function createAsk(body: unknown): { name: string; purpose: string } | null {
  const b = body && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>) : null;
  if (!b || Object.keys(b).some((k) => !CREATE_FIELDS.includes(k))) return null;
  if (typeof b.name !== "string" || typeof b.purpose !== "string") return null;
  return { name: b.name.replace(/\s+/g, " ").trim().slice(0, 120), purpose: b.purpose.trim().slice(0, 2000) };
}

/** A group's new words, or null when the body is not a name, a purpose, or both, and nothing else. Pure. */
export function wordsAsk(body: unknown): { name: string | null; purpose: string | null } | null {
  const b = body && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>) : null;
  if (!b || Object.keys(b).some((k) => !CREATE_FIELDS.includes(k))) return null;
  if (b.name !== undefined && typeof b.name !== "string") return null;
  if (b.purpose !== undefined && typeof b.purpose !== "string") return null;
  if (typeof b.name !== "string" && typeof b.purpose !== "string") return null;
  return {
    name: typeof b.name === "string" ? b.name.replace(/\s+/g, " ").trim().slice(0, 120) : null,
    purpose: typeof b.purpose === "string" ? b.purpose.trim().slice(0, 2000) : null,
  };
}

/** Why the door refuses this write, or null when it may go on to the person's Yes. Pure. */
export function powerDoorProblem(kind: PowerDoorKind, body: unknown, facts: PowerDoorFacts | null, holderId: string | null): string | null {
  // A new group needs no facts: it is born empty, and the route itself refuses the steward's name and a duplicate.
  if (kind === "group_create") {
    const ask = createAsk(body);
    if (!ask) return POWER_DOOR_WORDS.createShape;
    if (NEVER_GROUP_WORDS.test(`${ask.name} ${ask.purpose}`)) return POWER_DOOR_WORDS.createWords;
    return null;
  }
  if (!facts) return POWER_DOOR_WORDS.noFacts;
  const g = facts.group;
  if (!g.found) return POWER_DOOR_WORDS.noGroup;
  if (g.isExample) return POWER_DOOR_WORDS.example;
  if (g.grantsAdmin || g.capabilities.some(isPowerDoorNever)) return POWER_DOOR_WORDS.carries(g.name || g.id);
  if (kind === "group_words") {
    const ask = wordsAsk(body);
    if (!ask) return POWER_DOOR_WORDS.wordsShape;
    if (NEVER_GROUP_WORDS.test(`${ask.name ?? ""} ${ask.purpose ?? ""}`)) return POWER_DOOR_WORDS.createWords;
    return null;
  }
  if (kind === "group_power") {
    const caps = requestedCaps(body);
    if (!caps) return POWER_DOOR_WORDS.shape;
    const never = Array.from(new Set(caps.filter(isPowerDoorNever)));
    if (never.length) return POWER_DOOR_WORDS.never(never.map(labelOf).join(", "));
    return null;
  }
  const ask = holderAsk(body);
  if (!ask.action) return POWER_DOOR_WORDS.action;
  if (!ask.userId || !facts.person || !facts.person.found || facts.person.id !== ask.userId) return POWER_DOOR_WORDS.noPerson;
  if (facts.person.isAgent) return POWER_DOOR_WORDS.agentHolder;
  if (holderId && ask.userId === holderId) return POWER_DOOR_WORDS.self;
  // The person's Yes reads "makes them a holder", so an end that would move (server/lib/appointToGroup.ts) is not this door's.
  if ((body as { insteadOf?: unknown }).insteadOf !== undefined) return POWER_DOOR_WORDS.moveEnd;
  return null;
}

/** The write in plain words, for the person's Yes in the app and the agent's preview: which group, which power, which person. */
export interface PowerDoorDetail {
  group: string;
  adds: string[];
  removes: string[];
  person: string | null;
  action: "add" | "remove" | null;
  sentence: string;
}

/** The detail the person reads before pressing Yes. Call only after `powerDoorProblem` answered null. Pure. */
export function powerDoorDetail(kind: PowerDoorKind, body: unknown, facts: PowerDoorFacts | null): PowerDoorDetail {
  if (kind === "group_create") {
    const ask = createAsk(body) ?? { name: "", purpose: "" };
    return { group: ask.name, adds: [], removes: [], person: null, action: null, sentence: `Makes a new power group, ${ask.name}, with no powers and nobody in it. What it is for: ${ask.purpose}` };
  }
  if (!facts) return { group: "", adds: [], removes: [], person: null, action: null, sentence: "" };
  const group = facts.group.name || facts.group.id;
  if (kind === "group_words") {
    const ask = wordsAsk(body) ?? { name: null, purpose: null };
    const renamed = ask.name !== null && ask.name !== group;
    // The purpose's own closing mark comes off, so the sentence ends once.
    const purpose = ask.purpose === null ? null : ask.purpose.replace(/[.!?]+$/, "");
    const what = renamed && purpose !== null
      ? `Renames the power group ${group} to ${ask.name}, and rewords what it is for: ${purpose}`
      : renamed
        ? `Renames the power group ${group} to ${ask.name}`
        : purpose !== null
          ? `Rewords what the power group ${group} is for: ${purpose}`
          : `Leaves the power group ${group} as it is`;
    return { group, adds: [], removes: [], person: null, action: null, sentence: `${what}. Its powers and holders stay as they are.` };
  }
  if (kind === "group_power") {
    const caps = requestedCaps(body) ?? [];
    const before = new Set(facts.group.capabilities);
    const adds = caps.filter((c) => !before.has(c)).map(labelOf);
    const removes = facts.group.capabilities.filter((c) => !caps.includes(c)).map(labelOf);
    const parts = [adds.length ? `gives it: ${adds.join("; ")}` : "", removes.length ? `takes away: ${removes.join("; ")}` : ""].filter(Boolean);
    return { group, adds, removes, person: null, action: null, sentence: `Power group ${group}: ${parts.length ? parts.join(". It ") : "its powers stay as they are"}.` };
  }
  const ask = holderAsk(body);
  const person = facts.person?.name || ask.userId;
  const sentence = ask.action === "remove" ? `Takes ${person} out of the power group ${group}.` : `Makes ${person} a holder of the power group ${group}, with every power it carries.`;
  return { group, adds: [], removes: [], person, action: ask.action, sentence };
}

/** The facts the echo carries, so a group or person that changed between the two calls is asked again. */
export function powerDoorEcho(facts: PowerDoorFacts): Record<string, unknown> {
  return {
    group: facts.group.id,
    name: facts.group.name,
    carries: [...facts.group.capabilities].sort(),
    grantsAdmin: facts.group.grantsAdmin,
    ...(facts.person ? { person: facts.person.id, personIsAgent: facts.person.isAgent } : {}),
  };
}

/** The floor's line for the agent, in plain words: what this door opens, and what it never does. */
export const POWER_DOOR_KEPT =
  "Power groups: the agent helps build them only with your Yes in the app on each change and your permission quoted in the chat, and only by making a group, renaming or rewording one, giving a group its powers or adding or removing a holder. It never gives or takes away the steward's veto, the break-glass, the admin panel, a secrets power, a money or pay power, erasure, or a power over the agent accounts or their tokens; never touches a group that carries one; and never makes an agent account a holder, its own included. A new group is born with no powers and nobody in it, and a group's words never carry its powers or holders.";
