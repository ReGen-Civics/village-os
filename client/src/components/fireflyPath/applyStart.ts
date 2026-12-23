/**
 * WHERE A PROPOSAL STARTS FROM, for the role just opened (the ops report of 23 Dec 2026: an applicant looked at another
 * role and found hours of writing gone). Every way words are kept is weighed here, in one place:
 *
 *   1. THIS ROLE'S OWN WORDS. The newest of: what this page held before they looked elsewhere, this device's draft, and
 *      the draft a resume link opened. An older save never replaces newer words.
 *   2. THEIR UNSENT WORDS FOR ANOTHER ROLE, or what they wrote in a proposal already sent (applyCarry.ts), whichever is
 *      newer. The other role's own proposal stays saved exactly as it was.
 *   3. Nothing: a blank form.
 *
 * A ROLE ONLY LOOKED AT HOLDS NO WORDS. Opening a role writes a draft with nothing in it but a name and a time zone, and
 * that draft used to win over everything: `hasWords` is what tells the two apart.
 *
 * Reads through lib/safeStorage; everything else is pure.
 */
import { readStoredJson } from "@/lib/safeStorage";
import { draftKey, fromDraft, type ApplyDraft } from "./applyDraft";
import { carryAsDraft, readCarry, type ApplyCarry } from "./applyCarry";
import { at, hasWords, unfinishedOnDevice, type Unfinished } from "./unfinished";

/** The words alone, for telling whether anything changed: not when, nor which step. */
export function wordsOf(d: ApplyDraft): string {
  return JSON.stringify({ ...d, savedAt: "", step: 0, reached: 0, roleName: "" });
}

/** The unfinished proposals on one link: what this page still holds and what the device keeps, the newest of each role. */
export function unfinishedHere(link: string, held: ReadonlyMap<string, ApplyDraft>, lastStep: number, now = new Date()): Unfinished[] {
  const byRole = new Map<string, Unfinished>();
  for (const u of [...unfinishedOnDevice(lastStep, now).filter((x) => x.link === link.slice(0, 100)), ...Array.from(held, ([roleId, draft]) => ({ roleId, link, draft }))]) {
    const before = byRole.get(u.roleId);
    if (hasWords(u.draft) && (!before || at(u.draft) >= at(before.draft))) byRole.set(u.roleId, u);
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
  /** The role the unsent words were written for, and its name when it is known. */
  from?: { roleId: string; name: string };
  transcript?: string;
}

export interface StartFrom {
  link: string;
  lastStep: number;
  now?: Date;
  /** The draft a resume link opened for this role, or null. */
  server: { draft: Record<string, unknown>; savedAt: string } | null;
  /** What this page held for each role before they looked at another. */
  held: ReadonlyMap<string, ApplyDraft>;
  /** The words of the proposal just sent from this page. */
  justSent: ApplyCarry | null;
}

export function startFor(roleId: string, o: StartFrom): Start | null {
  const now = o.now ?? new Date();
  const read = readStoredJson("local", draftKey(roleId, o.link));
  const stored = fromDraft(read.status === "value" ? read.value : null, now, o.lastStep);
  const here = o.held.get(roleId) ?? null;
  const kept = at(here) >= at(stored) ? (here ?? stored) : stored;
  // The draft's own stamp, from the browser that wrote it; the server's when it carries none.
  const server = o.server ? fromDraft({ ...o.server.draft, savedAt: o.server.draft.savedAt ?? o.server.savedAt }, now, o.lastStep) : null;
  if (server && !(kept && hasWords(kept) && at(kept) > at(server))) return { kind: "server", draft: server };
  if (kept && hasWords(kept)) return { kind: "draft", draft: kept };

  const other = unfinishedHere(o.link, o.held, o.lastStep, now).find((u) => u.roleId !== roleId) ?? null;
  const carry = readCarry(o.link, roleId, o.lastStep, now) ?? (o.justSent ? carryAsDraft(o.justSent, roleId, now, o.lastStep) : null);
  if (other && at(other.draft) >= at(carry?.draft)) return { kind: "unsent", draft: bringTo(roleId, other.draft, kept), from: { roleId: other.roleId, name: other.draft.roleName ?? "" } };
  if (carry) return { kind: "carry", draft: kept ? { ...carry.draft, terms: kept.terms, extras: kept.extras } : carry.draft, transcript: carry.transcript };
  return kept ? { kind: "draft", draft: kept } : null;
}
