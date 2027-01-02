/**
 * A SETTING THAT HOLDS ROLE IDS, READ AS ROLE NAMES (the lead, 8 Dec 2026: "need this to provide human readable help").
 *
 * Some settings take role ids from the org chart: one role ("Paste the role id") or several ("separated by commas").
 * Their definitions carry `valueKind: "roleIds"` (shared/gameVariables.ts), so nothing here guesses from a setting's
 * words. Every card and page that shows such a value reads it through this one helper: the names from the chart, one per
 * line, the ids kept for a person who asks, and an id that names no role said as unknown, never dropped.
 *
 * PURE: the caller passes the chart's names in.
 */
import { ANCHOR_WORD, roleIdsOf } from "./proposalAskedRoles";

/** One id in a value, and the name the chart gives it, or null when no role on the chart has that id. */
export interface RoleRef {
  id: string;
  name: string | null;
}

/** A role-id value as people read it. */
export interface RoleIdsView {
  roles: RoleRef[];
  /** The value names every role seated in the anchor circle (the consenting roles' dial accepts the word). */
  anchor: boolean;
  /** The value names every role (the companions' dial accepts the word "all"). */
  every: boolean;
}

/** The word the companions' dial takes for every role. */
const ALL_WORD = "all";
const isWord = (id: string) => {
  const w = id.toLowerCase();
  return w === ANCHOR_WORD || w === ALL_WORD;
};

/** Every id the value names, the words "anchor" and "all" left out, in the order written. */
export function roleIdsIn(value: unknown): string[] {
  return roleIdsOf(value).filter((id) => !isWord(id));
}

/** Read a value against the chart's names. */
export function readRoleIds(value: unknown, nameOf: (id: string) => string | null | undefined): RoleIdsView {
  const all = roleIdsOf(value);
  return {
    anchor: all.some((id) => id.toLowerCase() === ANCHOR_WORD),
    every: all.some((id) => id.toLowerCase() === ALL_WORD),
    roles: all.filter((id) => !isWord(id)).map((id) => ({ id, name: nameOf(id)?.trim() || null })),
  };
}

export const ANCHOR_ROLES_WORDS = "Every role seated in the anchor circle";
export const EVERY_ROLE_WORDS = "Every role";
export const UNKNOWN_ROLE_WORDS = "unknown role";
export const NO_ROLE_WORDS = "No role named";

/** Each line the value reads as: the anchor word first, then each role's name, an unknown id as "unknown role". */
export function roleIdsLines(v: RoleIdsView): string[] {
  const lines = [...(v.every ? [EVERY_ROLE_WORDS] : []), ...(v.anchor ? [ANCHOR_ROLES_WORDS] : [])];
  for (const r of v.roles) lines.push(r.name ?? UNKNOWN_ROLE_WORDS);
  return lines;
}

/** The whole value in one line, for a stored sentence or a reader that cannot draw a list. */
export function roleIdsText(v: RoleIdsView): string {
  const lines = roleIdsLines(v);
  return lines.length ? lines.join(", ") : NO_ROLE_WORDS;
}

/**
 * The value shortened for a title: "the Source Steward", "the Source Steward and 6 more", "every role seated in the
 * anchor circle". The first named role leads; an unknown id is counted, never named.
 */
export function roleIdsShort(v: RoleIdsView): string {
  const known = v.roles.filter((r) => r.name !== null);
  const total = v.roles.length + (v.anchor ? 1 : 0) + (v.every ? 1 : 0);
  if (total === 0) return NO_ROLE_WORDS.toLowerCase();
  const lead = v.every ? EVERY_ROLE_WORDS.toLowerCase() : v.anchor ? ANCHOR_ROLES_WORDS.toLowerCase() : known.length ? `the ${known[0].name}` : "an unknown role";
  const rest = total - 1;
  return rest === 0 ? lead : `${lead} and ${rest} more`;
}

/** How many ids in the value name no role on the chart. */
export const unknownRoles = (v: RoleIdsView): number => v.roles.filter((r) => r.name === null).length;
