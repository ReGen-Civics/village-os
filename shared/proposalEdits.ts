/**
 * THE APPLICANT EDITS THEIR WHOLE APPLICATION, AND EVERY EDIT IS NOTED (the lead, 8 Dec 2026: "Can we change it that
 * they can edit EVERYTHING and this is accessible in their profile - and that any edits are noted.").
 *
 * This replaces "EDIT IS WITHDRAW AND SEND AGAIN" (the lead, 25 Nov 2026), which closed the application and lost its
 * files and its place in the review. An edit now changes the application in place, through the same checks a new
 * application meets, and the review goes on.
 *
 * WHEN. While the application waits and until it is sent to the anchor circle (ruling 7, 27 Nov 2026, kept by the
 * lead on 8 Dec 2026): the same window as refining why and aim (shared/proposalRefine.ts `mayRefine`). After that a
 * change goes only through the counter-offer (shared/counterOffer.ts).
 *
 * WHAT. Every answer the applicant wrote, their name among them (kept on the row, beside the body). Not what the village keeps about the application: its term, the letter they
 * aligned with, their language, the yes to letters, a decider's note, the counter-offer, the record itself. Three
 * locks, each said in words to the applicant:
 *  - THE ROLES may change (lane C3, the lead's call, 8 Dec 2026: "roles may change after sending, routed to the new
 *    holders"). A new role meets the same checks as on a first send, and the review goes to its holders
 *    (server/lib/applicationRoles.ts). The record names the roles before, by name (`appliedFor`).
 *  - THE TERMS, once a counter-offer exists, change only through the counter-offer: never two negotiations at once. The
 *    roles are part of the terms there (`termsOf`), so no role changes while a counter-offer is open.
 *  - THE ADDRESS is who they are: it is proved, and it never changes here.
 *
 * NOTED. Each save that changes something keeps one entry: when, which answers, and what each said before. The
 * reviewers see what changed since they last read the application (`changedSince`), and the applicant sees their own
 * history. Old files and recordings are deleted for real: the entry keeps a file's name, never its bytes, and only the
 * fact of a voice note. The whole record goes when the application is anonymised or erased
 * (server/repos/openProposals.ts `ANONYMISE_REMOVES`). Nothing here is scored, compared or read by an AI.
 */
import { counterOfferOf } from "./counterOffer";
import type { OpenProposalBody } from "./openProposals";

/** Every answer an applicant may change, in the order a reader meets them on the application. */
export const EDIT_KEYS = [
  "name",
  "kind",
  "appliedFor",
  "roles",
  "why",
  "aim",
  "card",
  "knowUs",
  "about",
  "references",
  "backgroundCheck",
  "selfKnowledge",
  "pieceSuggestions",
  "links",
  "socials",
  "photo",
  "files",
  "voice",
  "payAsk",
  "paySplit",
  "rampUp",
] as const;
export type EditKey = (typeof EDIT_KEYS)[number];

/** What each answer is called where a reader sees that it changed. Plain words; the client translates them. */
export const EDIT_KEY_WORDS: Record<EditKey, string> = {
  name: "Their name",
  kind: "The full proposal",
  appliedFor: "The roles applied for",
  roles: "What they bring to each role",
  why: "Why them",
  aim: "Their aim in the role",
  card: "Their role card",
  knowUs: "How they got to know us",
  about: "About them",
  references: "References",
  backgroundCheck: "Background check",
  selfKnowledge: "Human Design or Gene Keys",
  pieceSuggestions: "Suggestions on the role card",
  links: "Links to their work",
  socials: "Their social links",
  photo: "Their photo",
  files: "Files",
  voice: "Voice note",
  payAsk: "Pay ask",
  paySplit: "Pay split",
  rampUp: "Ramp-up",
};

/** The most entries kept: plenty for an application's few weeks, bounded so the row stays small. */
export const EDITS_MAX = 20;
/** The most characters one earlier answer keeps in an entry. Longer, and the entry says it was long, not what it said. */
export const EDIT_BEFORE_MAX = 12_000;

/** One save that changed something. `before` holds what each changed answer said before it, as a reader sees it. */
export interface ProposalEdit {
  /** When it was saved, ISO. */
  at: string;
  /** The answers that changed, in `EDIT_KEYS` order. */
  keys: EditKey[];
  /** What each said before. Absent for an answer that was empty before; `{ long: true }` for one too long to keep. */
  before: Partial<Record<EditKey, unknown>>;
}

/** The same value, said the same way, whatever order its keys were written in. */
export function canonical(value: unknown): string {
  if (value === undefined) return "";
  return JSON.stringify(value, (_k, v) => (v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, v[k]])) : v));
}

/**
 * The answer as the record keeps it: a file by its name, a voice note by the fact of it, everything else as written.
 * Never the bytes of a file, never a recording, never its transcript (the recordings are deleted when replaced).
 */
export function recordedAnswer(key: EditKey, value: unknown): unknown {
  if (value === undefined || value === null) return undefined;
  if (key === "files") return Array.isArray(value) ? value.map((f: any) => ({ name: String(f?.name ?? "") })) : undefined;
  if (key === "voice") return { voiceNote: true };
  // Their social links are for people's eyes alone (shared/applicantPhoto.ts), and the record of edits travels with the
  // application, so it says that they changed and never keeps the old ones.
  if (key === "socials") return { socialLinks: true };
  // Their photo likewise: that it changed, never which one it was.
  if (key === "photo") return { photo: true };
  return value;
}

/** The roles a body applies for, in its order. */
export function roleIdsOf(body: Partial<OpenProposalBody>): string[] {
  return (body.roles ?? []).map((r) => r.roleId);
}

/**
 * Which answers differ between two bodies, compared the way they are kept. A file is the same file by its id, a voice
 * note by its recordings' ids; everything else by its whole value.
 */
export function changedKeys(before: Partial<OpenProposalBody>, after: Partial<OpenProposalBody>): EditKey[] {
  const sameness = (key: EditKey, body: Partial<OpenProposalBody>): string => {
    const v = (body as Record<string, unknown>)[key];
    if (key === "files") return canonical(Array.isArray(v) ? v.map((f: any) => String(f?.id ?? "")) : []);
    if (key === "voice") {
      const voice = v as { notes?: Array<{ id?: string }>; clips?: Array<{ id?: string }>; transcript?: string } | undefined;
      return voice ? canonical({ notes: (voice.notes ?? []).map((n) => n.id), clips: (voice.clips ?? []).map((c) => c.id), transcript: voice.transcript ?? "" }) : "";
    }
    if (key === "photo") return String((v as { id?: unknown } | undefined)?.id ?? "");
    if (key === "paySplit") return canonical((v as { proposed?: unknown } | undefined)?.proposed);
    if (key === "roles") return canonical(Array.isArray(v) ? v.map((r: any) => ({ roleId: r?.roleId, note: r?.note ?? "", commitmentPct: r?.commitmentPct, payAsk: r?.payAsk, proposed: r?.paySplit?.proposed })) : []);
    if (key === "kind") return v === "conversation" ? "conversation" : "full";
    if (key === "appliedFor") return canonical(roleIdsOf(body));
    return canonical(v);
  };
  return EDIT_KEYS.filter((k) => sameness(k, before) !== sameness(k, after));
}

/**
 * One entry for a save, or null when nothing changed. `roleName` names a role for the record (the roles before are kept
 * by name, so a reader needs no lookup); without it, or for a role it does not know, the id stands.
 */
export function editEntry(before: Partial<OpenProposalBody>, after: Partial<OpenProposalBody>, at: Date, roleName?: (id: string) => string | null | undefined): ProposalEdit | null {
  const keys = changedKeys(before, after);
  if (!keys.length) return null;
  const was: Partial<Record<EditKey, unknown>> = {};
  for (const k of keys) {
    const kept = k === "appliedFor" ? roleIdsOf(before).map((id) => roleName?.(id) || id) : recordedAnswer(k, (before as Record<string, unknown>)[k]);
    if (kept === undefined) continue;
    was[k] = canonical(kept).length > EDIT_BEFORE_MAX ? { long: true } : kept;
  }
  return { at: at.toISOString(), keys, before: was };
}

/** The entries as stored, oldest first, dropping anything unreadable. */
export function readEdits(raw: unknown): ProposalEdit[] {
  if (!Array.isArray(raw)) return [];
  const known = new Set<string>(EDIT_KEYS);
  return raw
    .filter((e): e is Record<string, unknown> => !!e && typeof e === "object")
    .map((e) => ({
      at: typeof e.at === "string" ? e.at : "",
      keys: (Array.isArray(e.keys) ? e.keys : []).filter((k): k is EditKey => typeof k === "string" && known.has(k)),
      before: e.before && typeof e.before === "object" && !Array.isArray(e.before) ? (e.before as Partial<Record<EditKey, unknown>>) : {},
    }))
    .filter((e) => e.at && !Number.isNaN(Date.parse(e.at)) && e.keys.length)
    .slice(-EDITS_MAX);
}

/** The record with one more entry, the oldest dropped past `EDITS_MAX`. */
export function withEdit(record: readonly ProposalEdit[], entry: ProposalEdit): ProposalEdit[] {
  return [...record, entry].slice(-EDITS_MAX);
}

/**
 * What changed since this reader last read the application: the entries after their last read. A reader who has never
 * read it has nothing marked, because everything is new to them.
 */
export function changedSince(record: readonly ProposalEdit[], lastRead: Date | null): ProposalEdit[] {
  if (!lastRead) return [];
  return record.filter((e) => Date.parse(e.at) > lastRead.getTime());
}

/** The answers named across several entries, once each, in `EDIT_KEYS` order. */
export function keysAcross(entries: readonly ProposalEdit[]): EditKey[] {
  const named = new Set(entries.flatMap((e) => e.keys));
  return EDIT_KEYS.filter((k) => named.has(k));
}

/** The terms an applicant proposed, as the counter-offer lock compares them. */
export function termsOf(body: Partial<OpenProposalBody>): string {
  return canonical({
    commitmentPct: body.card?.commitmentPct,
    payAsk: body.payAsk,
    split: (body.paySplit as { proposed?: unknown } | undefined)?.proposed,
    rampUp: body.rampUp === true,
    roles: (body.roles ?? []).map((r) => ({ roleId: r.roleId, commitmentPct: r.commitmentPct, payAsk: r.payAsk, split: (r.paySplit as { proposed?: unknown } | undefined)?.proposed })),
  });
}

/** Why an edit was not saved. The applicant reads each in words (`EDIT_REFUSALS`). */
export type EditRefusal = "closed" | "roles_fixed" | "role_waiting" | "terms_in_offer" | "address_fixed" | "kind_fixed" | "changed" | "unchanged" | "too_many" | "faces_by_you";

/**
 * The locks, checked against the application as it is kept. Null when the edit may be saved. The freeze and the
 * decision are checked by the caller, under the row's lock.
 */
export function editLock(stored: OpenProposalBody, next: OpenProposalBody, sentEmail: string, storedEmail: string): EditRefusal | null {
  if (sentEmail.trim().toLowerCase() !== storedEmail.trim().toLowerCase()) return "address_fixed";
  // A conversation may become the full proposal (reviewers may invite them to complete it); never the other way.
  if (stored.kind !== "conversation" && next.kind === "conversation") return "kind_fixed";
  if (counterOfferOf(stored.counterOffer) && termsOf(stored) !== termsOf(next)) return "terms_in_offer";
  return null;
}

export const EDIT_REFUSALS: Record<EditRefusal, string> = {
  closed: "Your application can no longer be changed here: it has been decided, or it has gone to the anchor circle for review.",
  roles_fixed: "The roles you applied for can't change at this step. Everything else on your application can change here.",
  role_waiting: "You already have an application waiting for that role. Change that one, or withdraw it first.",
  terms_in_offer: "Your terms are in the counter-offer now, so they change there. Everything else on your application can change here.",
  address_fixed: "Your email address stays as it is: it is how we know it's you.",
  kind_fixed: "Your full proposal stays a full proposal.",
  changed: "Your application changed in another window while you were editing. Reload it and make your changes again.",
  unchanged: "Nothing has changed since you last saved.",
  too_many: "That's a lot of saves in a short time. Please wait a few minutes and save again.",
  faces_by_you: "Only you can change your photo and social links, on your own application. An agent can't change them for you.",
};
