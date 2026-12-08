/**
 * Every sentence the needs ceremony says, and the shapes it says them about.
 *
 * WHY THE COPY IS A FILE OF ITS OWN. Two callers print the same sentences (the
 * panel's screen 4 and its screen 6 both print the totality line, and the Setup
 * Wizard's step prints the scope line), and a test that wants to pin the exact
 * words a founder reads should be able to ask for them without rendering a
 * tree. A sentence built inline in JSX can only be asserted through markup, and
 * then a layout change breaks a copy test.
 *
 * The types are named against `server/lib/needs.ts`'s own, so a change there is
 * a compile error here and never a blank space on screen.
 *
 * NO CLASS NAMES IN THIS FILE. `scripts/check-theme-literals.mjs` and
 * `scripts/check-tailwind-gray.mjs` walk `.tsx` only, so a className parked in
 * a `.ts` file is a colour nobody checks. Every one of them lives in
 * `NeedsPieces.tsx`.
 */
import { i18n } from "@lingui/core";
import { msg, plural } from "@lingui/core/macro";
import {
  HUMAN_NEEDS,
  NEED_DEPTHS,
  NEED_DEPTH_LABELS,
  type NeedDepth,
  type NeedSubject,
} from "@shared/needs";

/* -------------------------------------------------------------------------- *
 * What the server sends. Named against server/lib/needs.ts's own types so a
 * change there is a compile error here and never a blank space on screen.
 * -------------------------------------------------------------------------- */

export interface ScopeRow {
  id: string;
  needKey: string;
  label: string;
  isCustom: boolean;
  depthTarget: NeedDepth;
  breadthTargetPct: number;
  note: string | null;
  sortOrder: number;
  active: boolean;
}

export interface ScopeSummary {
  answered: boolean;
  adopted: number;
  platformAdopted: number;
  customAdopted: number;
  retired: number;
  deepestTarget: NeedDepth | null;
}

export interface CoverageRow {
  needKey: string;
  label: string;
  depthTarget: NeedDepth;
  breadthTargetPct: number;
  counts: Record<NeedSubject, number>;
  total: number;
  primaryCount: number;
  uncovered: boolean;
}

export interface SeatingRow {
  needKey: string;
  label: string;
  seatsNeeded: number;
  seatsFilled: number;
  rolesWithNobodyInThem: Array<{ roleId: string; name: string; seats: number; held: number }>;
}

export interface CoverageReport {
  answered: boolean;
  summary: ScopeSummary;
  coverage: CoverageRow[];
  seatings: SeatingRow[];
  uncovered: string[];
}

/** One tag this sitting added, kept so its Remove button has an id to send. */
export interface FreshLink {
  id: string;
  needKey: string;
  subjectType: NeedSubject;
  subjectRef: string;
  subjectName: string;
}

/** What a founder is choosing for one need, before any of it is saved. */
export interface NeedDraft {
  key: string;
  label: string;
  isCustom: boolean;
  on: boolean;
  depth: NeedDepth;
  breadth: string;
  note: string;
}

export type Drafts = Record<string, NeedDraft>;

/* -------------------------------------------------------------------------- *
 * Pure copy. Every sentence a founder reads is built here, so a test can
 * assert the sentence and not a fragment of markup.
 * -------------------------------------------------------------------------- */

/** The five screens before the summary, in the order the ceremony asks them. */
export const SCREENS = [
  { n: 1, title: msg({ message: "What this village is for", context: "needs setup, title of screen 1" }) },
  { n: 2, title: msg({ message: "How far, on each", context: "needs setup, title of screen 2" }) },
  { n: 3, title: msg({ message: "For how many", context: "needs setup, title of screen 3" }) },
  { n: 4, title: msg({ message: "How much of each person's needs", context: "needs setup, title of screen 4" }) },
  { n: 5, title: msg({ message: "What meets them", context: "needs setup, title of screen 5" }) },
  { n: 6, title: msg({ message: "The whole of it", context: "needs setup, title of screen 6" }) },
] as const;

/**
 * What one rung means for one need, as a sentence.
 *
 * THE FIVE WORDS ARE THE DECK'S AND THESE SENTENCES ARE NOT. The deck prints
 * the ladder against an axis labelled "Depth of Needs to Meet" and gives no
 * definition of any rung: what it gives beside them is a scatter of example
 * organisations positioned against BOTH axes at once, so reading one of those
 * examples as the meaning of a rung would be inventing a claim the slide does
 * not make. Screen 2 says on the page that the five words are the deck's and
 * the sentences are this platform's reading of them.
 */
export function rungMeaning(depth: NeedDepth, label: string): string {
  if (depth === "deprived") return i18n._(msg({ message: `${label} goes unmet here, and this village is not taking that on.`, context: "needs setup, what the lowest rung means for one need" }));
  if (depth === "unmet") return i18n._(msg({ message: `This village sees that ${label} is short and has not built for it yet.`, context: "needs setup, what the second rung means for one need" }));
  if (depth === "alive") return i18n._(msg({ message: `${label} is alive here, and no member can count on it.`, context: "needs setup, what the third rung means for one need" }));
  if (depth === "satisfied") return i18n._(msg({ message: `A member can count on this village for ${label}.`, context: "needs setup, what the fourth rung means for one need" }));
  return i18n._(msg({ message: `People come here for ${label}, and it is one of the reasons this village exists.`, context: "needs setup, what the top rung means for one need" }));
}

/** The depth half of the summary sentence. */
export function depthPhrase(rows: ScopeRow[]): string {
  const live = rows.filter((r) => r.active);
  if (live.length === 0) return "";
  const indexes = live.map((r) => NEED_DEPTHS.indexOf(r.depthTarget));
  const low = Math.min(...indexes);
  const high = Math.max(...indexes);
  const lowWord = NEED_DEPTH_LABELS[NEED_DEPTHS[low]];
  const highWord = NEED_DEPTH_LABELS[NEED_DEPTHS[high]];
  if (low === high) return i18n._(msg({ message: `at ${lowWord} or better`, context: "needs setup, summary sentence: every need aims at one depth" }));
  return i18n._(msg({ message: `at targets from ${lowWord} to ${highWord}`, context: "needs setup, summary sentence: the needs aim at different depths" }));
}

/** The breadth half of the summary sentence. */
export function breadthPhrase(rows: ScopeRow[]): string {
  const live = rows.filter((r) => r.active);
  if (live.length === 0) return "";
  const pcts = live.map((r) => r.breadthTargetPct);
  const low = Math.min(...pcts);
  const high = Math.max(...pcts);
  if (low === high) {
    return low === 100
      ? i18n._(msg({ message: "for all of its members", context: "needs setup, summary sentence: every need aims at every member" }))
      : i18n._(msg({ message: `for ${low} percent of its members`, context: "needs setup, summary sentence: every need aims at one share of the members" }));
  }
  return i18n._(msg({ message: `for between ${low} and ${high} percent of its members, need by need`, context: "needs setup, summary sentence: the needs aim at different shares of the members" }));
}

/**
 * The sentence screens 4 and 6 both print, and the one a founder reads aloud.
 *
 * FOUR OF THE TEN AT SATISFIED FOR EVERYONE READS EXACTLY:
 *
 *   This village aims to meet 4 of the 10 needs, at Satisfied or better, for
 *   all of its members.
 *
 * The denominator is the ten plus whatever custom needs this village wrote,
 * because that is the list it chose from. An empty scope and a scope of zero
 * are different facts and get different sentences: `answered` is false only
 * for a village with no rows at all.
 */
export function totalitySentence(rows: ScopeRow[], answered: boolean): string {
  const live = rows.filter((r) => r.active);
  if (live.length === 0) {
    return answered
      ? i18n._(msg({ message: "This village has taken on none of the needs on its list. Everything it named has been retired.", context: "needs setup, summary sentence when every need was retired" }))
      : i18n._(msg({ message: "This village has not said which needs it is taking on.", context: "needs setup, summary sentence before the village has answered" }));
  }
  const total = HUMAN_NEEDS.length + rows.filter((r) => r.isCustom).length;
  const count = live.length;
  const depth = depthPhrase(rows);
  const breadth = breadthPhrase(rows);
  return i18n._(msg({ message: `This village aims to meet ${count} of the ${total} needs, ${depth}, ${breadth}.`, context: "needs setup, the summary sentence a founder reads aloud" }));
}

/** One line per need in scope, for the summary a founder reads aloud. */
export function needSentence(row: ScopeRow): string {
  const depth = NEED_DEPTH_LABELS[row.depthTarget];
  const pct = row.breadthTargetPct;
  const who = pct === 100
    ? i18n._(msg({ message: "every member", context: "needs setup, one need's line: the share of members, all of them" }))
    : i18n._(msg({ message: `${pct} percent of members`, context: "needs setup, one need's line: the share of members, a percentage" }));
  const label = row.label;
  return i18n._(msg({ message: `${label}, at ${depth} or better, for ${who}.`, context: "needs setup, one line per need in the summary" }));
}

/** What screen 5 says about a need with nothing tagged to it. */
export function uncoveredSentence(label: string): string {
  return i18n._(msg({ message: `Nothing in this village meets ${label} yet. A quest or a role tagged to it will show here.`, context: "needs setup, a need with nothing tagged to it" }));
}

/**
 * What IS tagged to one need, counted by kind, in one sentence.
 *
 * KINDS WITH NOTHING IN THEM ARE LEFT OUT. The first version of this screen
 * printed all six every time ("1 quests, 0 seats, 0 places to spend, 0 stays,
 * 0 events and 0 places on the map"), which buries the one real number in five
 * zeroes and reads like a fault. The zeroes are still true and still in the
 * payload; a founder reading this row wants what meets the need.
 */
export function coveredSentence(row: CoverageRow): string {
  const parts: string[] = [];
  const { quest, role, sink, stay, event, place } = row.counts;
  if (quest) parts.push(i18n._(msg({ message: plural(quest, { one: "# quest", other: "# quests" }), context: "needs setup, what meets a need: how many quests" })));
  if (role) parts.push(i18n._(msg({ message: plural(role, { one: "# role", other: "# roles" }), context: "needs setup, what meets a need: how many roles" })));
  if (sink) parts.push(i18n._(msg({ message: plural(sink, { one: "# place to spend", other: "# places to spend" }), context: "needs setup, what meets a need: how many places to spend" })));
  if (stay) parts.push(i18n._(msg({ message: plural(stay, { one: "# stay", other: "# stays" }), context: "needs setup, what meets a need: how many stays" })));
  if (event) parts.push(i18n._(msg({ message: plural(event, { one: "# event", other: "# events" }), context: "needs setup, what meets a need: how many events" })));
  if (place) parts.push(i18n._(msg({ message: plural(place, { one: "# place on the map", other: "# places on the map" }), context: "needs setup, what meets a need: how many places on the map" })));
  // `uncovered` is false whenever this is called, so `parts` cannot be empty in
  // practice. It is guarded anyway: the alternative is the string "undefined"
  // on a founder's screen if a future payload ever counts a kind this list does
  // not know about.
  if (parts.length === 0) return uncoveredSentence(row.label);
  const front = parts.slice(0, -1).join(", ");
  const last = parts[parts.length - 1];
  const list = parts.length === 1 ? parts[0] : i18n._(msg({ message: `${front} and ${last}`, context: "needs setup, what meets a need: the kinds joined into a list" }));
  const label = row.label;
  return row.total === 1
    ? i18n._(msg({ message: `${list} is tagged to ${label}.`, context: "needs setup, what meets a need: one thing is tagged" }))
    : i18n._(msg({ message: `${list} are tagged to ${label}.`, context: "needs setup, what meets a need: several things are tagged" }));
}

/** R18 in one line: roles needed, of roles filled, for one need. */
export function seatSentence(row: SeatingRow): string {
  if (row.seatsNeeded === 0) {
    const label = row.label;
    return i18n._(msg({ message: `No role is tagged to ${label}, so there is no role count to give for it.`, context: "needs setup, the role line for a need with no role tagged" }));
  }
  const { label } = row;
  const held = row.seatsFilled;
  const tagged = row.seatsNeeded;
  return i18n._(msg({ message: `${held} of the ${tagged} roles tagged to ${label} are held.`, context: "needs setup, the role line: how many tagged roles are held" }));
}

/**
 * Whether a need's seat line is worth printing at all.
 *
 * A village with no seat tagged to anything got `seatSentence`'s "no seat is
 * tagged" under EVERY need, which is four copies of one fact and reads as four
 * separate problems. The line earns its place when there are seats to count,
 * or when a tagged role has nobody in it, which is the R18 fact a founder
 * needs to see. The village-level version of the same sentence prints once on
 * the summary.
 */
export function seatLineWorthSaying(row: SeatingRow): boolean {
  return row.seatsNeeded > 0 || row.rolesWithNobodyInThem.length > 0;
}

/**
 * The one line the Setup Wizard step shows above its button.
 *
 * A NULL SUMMARY IS NOT A ZERO. The read has not landed, or it refused, and
 * that is a different fact from a village that took on nothing. The step's own
 * row says the same thing through `needsObservation`, and these two must agree.
 */
export function stepSummaryLine(summary: ScopeSummary | null): string {
  if (summary === null) {
    return i18n._(msg({ message: "The needs scope has not been read back yet, so this step says nothing about it either way.", context: "setup wizard, needs step line when the scope could not be read" }));
  }
  if (summary.adopted === 0) {
    return summary.answered
      ? i18n._(msg({ message: "Everything this village took on has since been retired, so nothing is in scope.", context: "setup wizard, needs step line when every need was retired" }))
      : i18n._(msg({ message: "Nothing is in scope yet. The first screen is where a village says what it is for.", context: "setup wizard, needs step line before any need was taken on" }));
  }
  const needs = i18n._(msg({ message: plural(summary.adopted, { one: "# need in scope", other: "# needs in scope" }), context: "setup wizard, needs step line: how many needs are in scope" }));
  const retired = summary.retired;
  return retired > 0
    ? i18n._(msg({ message: `${needs}, and ${retired} retired.`, context: "setup wizard, needs step line: needs in scope and how many are retired" }))
    : i18n._(msg({ message: `${needs}.`, context: "setup wizard, needs step line: needs in scope, none retired" }));
}

/* -------------------------------------------------------------------------- *
 * The panel.
 * -------------------------------------------------------------------------- */

export function draftsFrom(scope: ScopeRow[]): { drafts: Drafts; order: string[] } {
  const drafts: Drafts = {};
  const order: string[] = [];
  for (const need of HUMAN_NEEDS) {
    order.push(need.id);
    drafts[need.id] = {
      key: need.id,
      label: need.label,
      isCustom: false,
      on: false,
      depth: "satisfied",
      breadth: "100",
      note: "",
    };
  }
  for (const row of scope) {
    if (!drafts[row.needKey]) order.push(row.needKey);
    drafts[row.needKey] = {
      key: row.needKey,
      label: row.label,
      isCustom: row.isCustom,
      on: row.active,
      depth: row.depthTarget,
      breadth: String(row.breadthTargetPct),
      note: row.note ?? "",
    };
  }
  return { drafts, order };
}
