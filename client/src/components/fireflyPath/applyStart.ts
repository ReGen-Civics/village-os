/**
 * WHERE A PROPOSAL STARTS FROM, for the role just opened. Every way words are kept is weighed here, in one place:
 *
 *   1. THIS ROLE'S OWN WORDS. The newest of: what this page held before they looked elsewhere, this device's draft, and
 *      the draft a resume link opened. An older save never replaces newer words.
 *   2. THEIR UNSENT WORDS FOR ANOTHER ROLE, or what they wrote in a proposal already sent (applyCarry.ts), whichever is
 *      newer. The other role's own proposal stays saved exactly as it was.
 *   3. Nothing: a blank form.
 *
 * Only words this reader may see are weighed (unfinished.ts `isTheirs`), and they are dated by when they last changed.
 *
 * A ROLE ONLY LOOKED AT HOLDS NO WORDS. A draft can hold a commitment and nothing written: `hasWords` tells the two apart,
 * and `look` tells what somebody changed from what the page filled in by itself.
 *
 * Reads this browser through unfinished.ts and applyCarry.ts; everything else is pure.
 */
import { draftKey, fromDraft, type ApplyDraft } from "./applyDraft";
import { carryAsDraft, readCarry, type ApplyCarry } from "./applyCarry";
import { at, draftAt, hasWords, unfinishedOnDevice, type Unfinished } from "./unfinished";

/** The words alone, for telling whether anything changed: not when, nor which step. */
export function wordsOf(d: ApplyDraft): string {
  return JSON.stringify({ ...d, savedAt: "", step: 0, reached: 0, roleName: "" });
}

/** The role open on the page: its words as last looked at, when they last changed, and where they came from. */
export interface OpenRole {
  words: string;
  at: string;
  step: string;
  kind: Start["kind"] | null;
  /** How many times the page had filled words in by itself: opened a role, or read its files back. */
  filled: number;
}
export const NOTHING_OPEN: OpenRole = { words: "", at: "", step: "", kind: null, filled: 0 };

/** A role as it opens on what `startFor` found, or on nothing. The page is still to fill it in. */
export function openedOn(start: Start | null, now = new Date()): OpenRole {
  const d = start?.draft;
  return { words: "", at: d?.savedAt ?? now.toISOString(), step: d ? `${d.step}/${d.reached}` : "0/0", kind: start?.kind ?? null, filled: -1 };
}

/**
 * Look at the open role again. A change dates its words anew. What the page filled in by itself is taken as it is, and is no
 * change, unless a `hand` was at the form in that same moment: then the two came together, and it is one.
 */
export function look(o: OpenRole, words: string, step: string, filled: number, hand = false, now = new Date()): { open: OpenRole; changed: boolean; moved: boolean } {
  const changed = o.filled === filled ? o.words !== words : hand;
  return { open: { ...o, words, step, filled, at: changed ? now.toISOString() : o.at }, changed, moved: o.step !== step };
}

/** Whether the words on the page are this role's own: somebody changed one here, or it opened on its own draft or private link. */
export const isOwn = (o: OpenRole, changed: boolean): boolean => changed || o.kind === "draft" || o.kind === "server";

/** The unfinished proposals on one link: what this page still holds and what the device keeps for this reader, the newest of each role. */
export function unfinishedHere(link: string, held: ReadonlyMap<string, ApplyDraft>, lastStep: number, reader = "", now = new Date()): Unfinished[] {
  const byRole = new Map<string, Unfinished>();
  const onPage: Unfinished[] = Array.from(held, ([roleId, draft]) => ({ key: draftKey(roleId, link, reader), roleId, link, draft }));
  for (const u of [...unfinishedOnDevice(lastStep, reader, now).filter((x) => x.link === link.slice(0, 100)), ...onPage]) {
    const before = byRole.get(u.roleId);
    // Every change has a time of its own, so the page's copy and the browser's are the same words when their times are.
    if (hasWords(u.draft) && (!before || at(u.draft) >= at(before.draft))) byRole.set(u.roleId, { ...u, kept: u.kept || at(u.draft) === at(before?.draft) });
  }
  return Array.from(byRole.values()).sort((a, b) => at(b.draft) - at(a.draft));
}

/**
 * Their unsent words for one role, as the start of another's. What is about the first role alone starts fresh: its
 * terms, price and added roles, and their notes on its card. `mine` is this role's own draft with no words in it yet,
 * whose terms (a commitment set on the card, say) are kept.
 */
export function bringTo(roleId: string, from: ApplyDraft, mine: ApplyDraft | null): ApplyDraft {
  return {
    ...from,
    step: 0,
    reached: 0,
    items: from.items.map((g) => ({ ...g, roleId })),
    terms: mine?.terms ?? { answers: {}, commitmentPct: null, payAsk: null },
    extras: mine?.extras,
    rampUp: mine?.rampUp ?? false,
    pieceSuggestions: [],
  };
}

export interface Start {
  /** "server": a resume link's. "draft": this role's own. "unsent": brought from another role. "carry": from one already sent. */
  kind: "server" | "draft" | "unsent" | "carry";
  draft: ApplyDraft;
  /** This browser keeps the words, or the ones they were brought from. Not set: only the open page does. */
  kept?: boolean;
  /** Where the words are kept when it is not where this role keeps its own: the other role and its name, when they were written for one. */
  from?: { key: string; roleId?: string; name?: string };
  transcript?: string;
}

export interface StartFrom {
  link: string;
  lastStep: number;
  now?: Date;
  /** Who is reading, by their address; "" for nobody we know (applyDraft.ts `whose`). */
  reader?: string;
  /** The draft a resume link opened for this role, or null. */
  server: { draft: Record<string, unknown>; savedAt: string } | null;
  /** What this page held for each role before they looked at another. */
  held: ReadonlyMap<string, ApplyDraft>;
  /** The words of the proposal just sent from this page. */
  justSent: ApplyCarry | null;
}

export function startFor(roleId: string, o: StartFrom): Start | null {
  const now = o.now ?? new Date();
  const reader = o.reader ?? "";
  const key = draftKey(roleId, o.link, reader);
  // Its own draft under its own key, holding a commitment and no words yet. With words, it is weighed below or is not theirs.
  const blank = draftAt(key, now, o.lastStep);
  const own = blank && !hasWords(blank) ? blank : null;
  // The newest words for it, on this page or in this browser: one kept elsewhere was written before we knew the reader.
  const words = unfinishedHere(o.link, o.held, o.lastStep, reader, now);
  const mine = words.find((u) => u.roleId === roleId);
  const server = o.server ? serverDraft(o.server, now, o.lastStep) : null;
  if (server && !(mine && at(mine.draft) > at(server))) return { kind: "server", draft: server };
  if (mine) return { kind: "draft", draft: mine.draft, kept: mine.kept, ...(mine.key === key ? {} : { from: { key: mine.key } }) };

  const terms = o.held.get(roleId) ?? own;
  const other = words.find((u) => u.roleId !== roleId);
  const sent = o.justSent ? carryAsDraft(o.justSent, roleId, now, o.lastStep) : null;
  const carry = readCarry(o.link, roleId, o.lastStep, now, reader) ?? (sent && { key: "", ...sent });
  if (other && at(other.draft) >= at(carry?.draft)) return { kind: "unsent", draft: bringTo(roleId, other.draft, terms), kept: other.kept, from: { key: other.key, roleId: other.roleId, name: other.draft.roleName } };
  if (carry) return { kind: "carry", draft: terms ? { ...carry.draft, terms: terms.terms, extras: terms.extras } : carry.draft, transcript: carry.transcript, kept: !!carry.key, from: { key: carry.key } };
  return terms ? { kind: "draft", draft: terms } : null;
}

/** A saved copy read back: how long it is kept is the server's to say, and it is dated by when its words last changed. */
function serverDraft(s: { draft: Record<string, unknown>; savedAt: string }, now: Date, lastStep: number): ApplyDraft | null {
  const d = fromDraft({ ...s.draft, savedAt: s.savedAt }, now, lastStep);
  const wrote = Date.parse(String(s.draft.savedAt));
  return d && Number.isFinite(wrote) ? { ...d, savedAt: new Date(wrote).toISOString() } : d;
}
