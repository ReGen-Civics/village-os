/**
 * DECISIONS AND HYPHA: the words and rules both sides of the wire share.
 *
 * A village decides in one of three places:
 *   village  its own votes, and nothing is written anywhere else
 *   both     its own votes, and each rule change that carries is also recorded on Hypha
 *   hypha    rule changes are voted on Hypha, which is `governance.default_method` = hypha
 *
 * There is one truth about the third. `hypha.decisions_home` holds only the
 * first two, and `decisionsHomeFrom` reads the third off the voting method, so
 * no two settings can ever disagree about where a vote happens.
 *
 * Nothing here reads a chain, a database or a clock.
 */
import { villageBallotMethod, type Criticality } from "./governanceEngine";

export const DECISIONS_HOMES = ["village", "both", "hypha"] as const;
export type DecisionsHome = (typeof DECISIONS_HOMES)[number];

/** Which carried changes wait here until Hypha shows them passed. */
export const CONFIRM_CHOICES = ["none", "structural", "all"] as const;
export type ConfirmChoice = (typeof CONFIRM_CHOICES)[number];

export function decisionsHomeFrom(stored: string, votingMethod: string): DecisionsHome {
  if (votingMethod.trim() === "hypha") return "hypha";
  return stored.trim() === "both" ? "both" : "village";
}

/** A value this build does not know waits for structural changes, which is what ships. */
export function confirmChoiceFrom(stored: string): ConfirmChoice {
  return (CONFIRM_CHOICES as readonly string[]).includes(stored) ? (stored as ConfirmChoice) : "structural";
}

/**
 * The votes that are recorded on Hypha: changes to the Game's own rules, and the
 * governing purpose. What goes there is what a visitor may read here, with every
 * member's name taken out (`prepareRecord` in server/lib/hypha/decisions.ts).
 *
 * A LIST OF WHAT GOES, so a kind of vote added later stays home until somebody
 * says otherwise. Everything about a named person stays out of it, and so does
 * every vote that fixes its own method: starting the Game, handing a power over
 * or back, how votes are counted, agreements. `hyphaDecisions.test.ts` holds that.
 */
export const RECORDED_SUBJECTS: readonly string[] = ["mechanics", "mint_rule", "gps_change"];

/** The dials that say where decisions live. */
const WAY_BACK_KEYS: readonly string[] = ["hypha.decisions_home", "hypha.decisions_confirm", "governance.default_method", "module:hypha"];

/**
 * Does a carried change wait for Hypha before it takes effect here?
 *
 * A change that only moves the dials saying where decisions live never waits.
 * Otherwise a village whose space on Hypha has stopped working could not vote
 * its way back.
 */
export function waitsForHypha(choice: ConfirmChoice, tier: Criticality, keys: readonly string[]): boolean {
  if (keys.length > 0 && keys.every((k) => WAY_BACK_KEYS.includes(k))) return false;
  return choice === "all" || (choice === "structural" && tier !== "routine");
}

/**
 * The one vote a village that decides on Hypha always holds here: the one that
 * brings deciding home. It moves the voting method off Hypha, and it moves
 * nothing but the dials saying where decisions live, so no other change can ride
 * on it. It asks nothing of Hypha, of the module or of Base, because each of
 * them may be the very thing that stopped working.
 */
export function bringsDecisionsHome(changes: ReadonlyArray<{ key?: unknown; to?: unknown }>): boolean {
  return (
    changes.every((c) => WAY_BACK_KEYS.includes(String(c.key ?? ""))) &&
    changes.some((c) => c.key === "governance.default_method" && villageBallotMethod(String(c.to ?? "hypha")) !== "hypha")
  );
}

/**
 * Does this change hand deciding to Hypha? It is asked of the village at the constitutional bar (`pricingOf` in
 * server/lib/mechanics.ts), because after it the smaller bar of the space there decides most changes. Coming home
 * keeps the price of the setting itself.
 */
export function takesDecisionsToHypha(change: { key?: unknown; to?: unknown }): boolean {
  return change.key === "governance.default_method" && villageBallotMethod(String(change.to ?? "")) === "hypha";
}

/** Waiting for Hypha: it carried here, and Hypha has not answered. A steward's veto stops it here, inside the limits of any veto, and so does another vote of the village. */
export function waitsNow(r: { waits: boolean; state: RecordState }): boolean {
  return r.waits && (r.state === "prepared" || r.state === "bound" || r.state === "matched");
}

/**
 * Where one record stands.
 *   waiting    carried here and not in effect yet, so there is nothing to record
 *   prepared   ready for somebody to put on Hypha
 *   bound      a proposal on Hypha was named, and a second person has not read it
 *   matched    its words were read and match; Hypha's vote decides
 *   confirmed  Hypha passed it
 *   refused    Hypha ended it without passing it
 *   dropped    the village itself stopped or withdrew the decision
 */
export const RECORD_STATES = ["waiting", "prepared", "bound", "matched", "confirmed", "refused", "dropped"] as const;
export type RecordState = (typeof RECORD_STATES)[number];

/** `ballot` passed here. `proposal` is voted on Hypha. `note` is anything else a part of the module records. */
export type RecordKind = "ballot" | "proposal" | "note";

/**
 * What Base last said about the proposal a record names. Null until it has been read.
 * `over`: its time to vote has passed and nobody has asked Hypha to settle it. Hypha settles
 * nothing by itself, so such a one may still pass, and may also stay like this for good.
 * `ended`: the votes there were counted and it did not pass.
 * `gone`: it closed with no answer, because it was taken back or too few voted. The record may be published again.
 */
export type ChainSeen = "open" | "over" | "passed" | "ended" | "gone";

export interface HyphaRecordView {
  id: string;
  kind: RecordKind;
  state: RecordState;
  /** The decision does not take effect here before Hypha passes it. */
  waits: boolean;
  title: string;
  text: string;
  /** The text `digest` is made from, byte for byte. */
  document: string;
  code: string;
  digest: string;
  /** The decision's own page here. */
  path: string | null;
  proposalId: string | null;
  proposalUrl: string | null;
  seen: ChainSeen | null;
  boundBy: string | null;
  matchedBy: string | null;
  /** Read by the same person who named it, because nobody else could. */
  alone: boolean;
  note: string | null;
  createdAt: string;
  /** Whether the reader may say the words match, or why somebody else has to. */
  mayMatch: boolean;
  assistant: string;
}

export interface AdminDecisions {
  home: DecisionsHome;
  confirm: ConfirmChoice;
  moduleOn: boolean;
  spaceId: string | null;
  /** Hypha's own page for a new agreement in this village's space. Null when the address is missing or not a space's. */
  createUrl: string | null;
  /** How many people here could put a record on Hypha or check one. */
  stewards: number;
  records: HyphaRecordView[];
}

/** A proposal on Hypha that could be this record. */
export interface FoundProposal {
  id: string;
  openedAt: string;
  seen: ChainSeen;
}

/** The line a decision's own page carries. */
export interface DecisionRecordLine {
  state: RecordState;
  waits: boolean;
  /** The proposal's page on Hypha, or the village's agreements there. Null when neither is known. */
  url: string | null;
  proposalId: string | null;
  /** The code the record on Hypha carries, and the text it is made from. The text is null for a reader the decision's own document is kept from. */
  digest: string;
  document: string | null;
}

// ── Hypha's own limits ──────────────────────────────────────────────────────

export const HYPHA_TITLE_MAX = 50;
export const HYPHA_TEXT_MAX = 4000;

const clip = (s: string, max: number): string => (s.length <= max ? s : `${s.slice(0, Math.max(0, max - 3)).trimEnd()}...`);

/** At most 50 characters, and the code always survives: it is how a person finds this record again. */
export function recordTitle(title: string, code: string): string {
  return `${clip(title.replace(/\s+/g, " ").trim(), HYPHA_TITLE_MAX - code.length - 1)} ${code}`.trim();
}

/** The text a person pastes on Hypha. The digest line is last and is never cut. */
export function recordText(input: {
  opening: string;
  title: string;
  url: string | null;
  changes: readonly string[];
  why: string;
  code: string;
  digest: string;
}): string {
  const foot = [
    "",
    input.url ? `The full decision: ${input.url}` : null,
    `Record ${input.code}`,
    `SHA-256 of the text the village keeps, with nobody named in it: ${input.digest}`,
  ].filter((l): l is string => l !== null).join("\n");
  const room = HYPHA_TEXT_MAX - foot.length - 1;
  const head = `${input.opening}\n\n**${input.title.trim()}**`;
  const changes = input.changes.length ? `\n\nWhat changes:\n${input.changes.map((c) => `- ${c}`).join("\n")}` : "";
  const why = input.why.trim() ? `\n\nWhy:\n${input.why.trim()}` : "";
  // The reasons are cut before the changes are: the changes are what is decided.
  const fixed = head + changes;
  return `${clip(fixed.length + 40 < room ? fixed + clip(why, room - fixed.length) : fixed, room)}\n${foot}`;
}

// ── Hypha's addresses ───────────────────────────────────────────────────────

/**
 * A space's own address on Hypha, whatever page of it was pasted:
 * `https://app.hypha.earth/en/dho/<space>`. Null when it is not one, so a wrong
 * address shows no button at all.
 */
export function spaceAddress(orgUrl: string): { root: string; slug: string } | null {
  try {
    const url = new URL(String(orgUrl ?? "").trim());
    const m = /^\/(?:([a-z]{2})\/)?dho\/([^/]+)/.exec(url.pathname);
    if (url.protocol !== "https:" || !m) return null;
    return { root: `${url.origin}/${m[1] ?? "en"}/dho/${m[2]}`, slug: m[2] };
  } catch {
    return null;
  }
}

/** Where a new agreement is written in that space. Hypha reads nothing from the address, so nothing is added to it. */
export function newAgreementUrl(orgUrl: string): string | null {
  const space = spaceAddress(orgUrl);
  return space && `${space.root}/agreements/create`;
}

export const agreementsUrl = (orgUrl: string): string | null => {
  const space = spaceAddress(orgUrl);
  return space && `${space.root}/agreements`;
};

/**
 * What a person pasted to name a proposal.
 *
 * A proposal's page on Hypha is `/en/dho/<space>/agreements/proposal/<title>-<letters>`.
 * It carries no number, and the number is what Base knows it by, so the address
 * is kept as a link and the number has to come from Base. The space's own name
 * is never read as a number, even when it is all digits.
 */
export function readProposalInput(input: string): { number: string | null; url: string | null } {
  const s = String(input ?? "").trim();
  if (/^#?[0-9]{1,30}$/.test(s)) {
    const n = s.replace(/^#?0*/, "");
    return { number: n || null, url: null };
  }
  try {
    const url = new URL(s);
    if (url.protocol !== "https:") return { number: null, url: null };
    const parts = url.pathname.replace(/\/dho\/[^/]+/, "").split("/").filter((p) => /^[1-9][0-9]{0,29}$/.test(p));
    return { number: parts.at(-1) ?? null, url: url.href.slice(0, 500) };
  } catch {
    return { number: null, url: null };
  }
}

/** What to paste into an assistant that has Hypha connected. It writes a draft there, and a person submits it. */
export function assistantText(input: { slug: string; title: string; text: string }): string {
  return [
    "With the Hypha connector, call hypha_create_proposal_draft once with exactly these values, then give me the link it returns. Change no word. Do not submit anything: I read the draft on Hypha and submit it myself.",
    "",
    JSON.stringify({ spaceSlug: input.slug, proposalType: "collective-agreement", fields: { title: input.title, description: input.text } }, null, 2),
  ].join("\n");
}
