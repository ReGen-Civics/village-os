/**
 * EVERY POWER, AS THE POWER GROUPS PAGE OFFERS IT (the lead, 1 Dec 2026). Pure.
 *
 * Each power in its own words (the gate's labels, `CAPABILITY_LABELS`, and what a holder can do,
 * `CAPABILITY_CONSEQUENCE`), grouped by what it is for (`POWER_FAMILY`, the same families the members' /powers page
 * shows), and searchable by the words a person would type ("email", "forms").
 *
 * NOTHING IS HIDDEN SILENTLY. A power that cannot go on a group from here is still listed, with its state, and the
 * page says why in words:
 *   - "seat-only": the steward's veto. Only the Steward seat carries it, filled by the village's vote; the group
 *     powers route refuses it in both directions (`stewardSeatRefusal`, server/lib/roleGrants.ts).
 *   - "not-yours": a power the person does not hold themselves. The route gives only what the giver holds
 *     (`giveOnlyWhatYouHold`, server/routes/seatPowerGroups.ts).
 * The server decides both again on every save; this only says it first.
 */
import { ALL_CAPABILITIES, CAPABILITY_LABELS, type Capability } from "@shared/capabilities";
import { CAPABILITY_CONSEQUENCE } from "@shared/draftKinds";
import { POWER_FAMILIES, POWER_FAMILY, type PowerFamily } from "@shared/powerBoard";

export type ChoiceState = "open" | "seat-only" | "not-yours";

export interface PowerChoice {
  capability: Capability;
  /** The gate's own label, the power's name. */
  label: string;
  /** What a holder can do, in a sentence. */
  does: string;
  family: PowerFamily;
  state: ChoiceState;
}

/** The power only the Steward seat carries. */
export const SEAT_ONLY: readonly Capability[] = ["steward.veto"];

/**
 * Words a person types for a power that its label does not hold. Keyed by the union, so a key that leaves the gate
 * is a type error here.
 */
export const SEARCH_WORDS: Partial<Record<Capability, readonly string[]>> = {
  "comms.manage": ["email", "mail", "letters", "newsletter", "automations", "address book"],
  "intake.moderate": ["forms", "applications", "submissions", "reports", "queue", "inbox"],
  "operator.accounts": ["accounts", "sign in", "stage", "exits", "players"],
  "member.vouch": ["joining", "applicants", "vouch"],
  "member.superVouch": ["joining", "admit", "membership"],
  "org.seat": ["seat", "roles", "people", "appoint"],
  "power.assign": ["powers", "groups", "permissions"],
  "story.tell": ["pages", "story", "public"],
  "feed.announce": ["announcements", "news"],
  "role.pay": ["pay", "budget", "salary"],
  "cash.pay": ["pay", "payments", "invoices"],
  "event.manage": ["calendar", "events"],
  "dial.set": ["settings", "dials"],
  "module.switch": ["modules", "features"],
};

/** Every power, in the families' order, with what this person may do with it on a group. */
export function powerChoices(mayGive: (cap: Capability) => boolean): PowerChoice[] {
  const order = new Map(POWER_FAMILIES.map((f, i) => [f.id, i]));
  return ALL_CAPABILITIES.map((capability) => ({
    capability,
    label: CAPABILITY_LABELS[capability],
    does: CAPABILITY_CONSEQUENCE[capability] ?? CAPABILITY_LABELS[capability],
    family: POWER_FAMILY[capability],
    state: (SEAT_ONLY.includes(capability) ? "seat-only" : mayGive(capability) ? "open" : "not-yours") as ChoiceState,
  })).sort((a, b) => (order.get(a.family) ?? 99) - (order.get(b.family) ?? 99));
}

/** Whether a power answers what the person typed: its name, its sentence or its search words. */
export function matches(choice: PowerChoice, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const hay = [choice.label, choice.does, ...(SEARCH_WORDS[choice.capability] ?? [])].join(" ").toLowerCase();
  return q.split(/\s+/).every((word) => hay.includes(word));
}

export interface FamilyGroup {
  family: PowerFamily;
  title: string;
  choices: PowerChoice[];
}

/** The powers that answer the query, grouped by family in the families' order. A family with none is left out. */
export function groupedChoices(choices: readonly PowerChoice[], query: string): FamilyGroup[] {
  return POWER_FAMILIES.map((f) => ({ family: f.id, title: f.title, choices: choices.filter((c) => c.family === f.id && matches(c, query)) })).filter(
    (g) => g.choices.length > 0,
  );
}

/**
 * A power's name as the end of "Give X the power to …": its label, lower-cased at the front and cut at its colon.
 * "Run the village's email: its automations, …" reads "run the village's email".
 */
export function powerPhrase(label: string): string {
  const head = label.split(":")[0].trim();
  return head.charAt(0).toLowerCase() + head.slice(1);
}

/** "a", "a and b", "a, b and c". */
export function joinPhrases(phrases: readonly string[], and: string): string {
  if (phrases.length <= 1) return phrases[0] ?? "";
  return `${phrases.slice(0, -1).join(", ")} ${and} ${phrases[phrases.length - 1]}`;
}

/** The powers among `added` that no group but this one would carry: each is confirmed by name (`grantedEscalations`). */
export function firstHomes(added: readonly string[], groupId: string, groups: ReadonlyArray<{ id: string; capabilities?: readonly string[] }>): string[] {
  const elsewhere = new Set(groups.filter((g) => g.id !== groupId).flatMap((g) => g.capabilities ?? []));
  return added.filter((c) => !elsewhere.has(c));
}

/** The powers a change adds and takes away, in the families' order. */
export function powerChange(before: readonly string[], after: readonly string[]): { added: Capability[]; removed: Capability[] } {
  const was = new Set(before);
  const now = new Set(after);
  return {
    added: ALL_CAPABILITIES.filter((c) => now.has(c) && !was.has(c)),
    removed: ALL_CAPABILITIES.filter((c) => was.has(c) && !now.has(c)),
  };
}

/**
 * Whether a power's "does" line says anything its name does not. Where the gate has no consequence sentence the line
 * falls back to the label, and a card then read its own title twice (admin phone pass, 7 Dec 2026).
 */
export function saysMore(choice: Pick<PowerChoice, "label" | "does">): boolean {
  const plain = (x: string) => x.trim().toLowerCase().replace(/[.:;,!\s]+$/, "");
  return plain(choice.does) !== "" && plain(choice.does) !== plain(choice.label);
}
